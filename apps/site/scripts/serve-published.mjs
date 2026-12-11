#!/usr/bin/env node
/* Static file host for measuring the published tree. */

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.map': 'application/json; charset=utf-8',
};

function resolveFile(root, pathname) {
    let decoded;
    try {
        decoded = decodeURIComponent(pathname);
    } catch {
        return null;
    }
    const candidate = resolve(join(root, normalize(decoded)));
    if (candidate !== root && !candidate.startsWith(root + sep)) return null;
    if (!existsSync(candidate)) return null;
    if (statSync(candidate).isDirectory()) {
        const index = join(candidate, 'index.html');
        return existsSync(index) ? index : null;
    }
    return candidate;
}

const COMPRESSIBLE = new Set([
    '.html',
    '.css',
    '.js',
    '.mjs',
    '.json',
    '.xml',
    '.txt',
    '.svg',
    '.map',
]);

function acceptsGzip(header = '') {
    const qualities = new Map(
        header.split(',').map((entry) => {
            const [encoding, ...params] = entry.trim().toLowerCase().split(';');
            const q = params
                .map((p) => p.trim())
                .find((p) => p.startsWith('q='));
            return [encoding, q === undefined ? 1 : Number(q.slice(2))];
        }),
    );
    return (qualities.get('gzip') ?? qualities.get('*') ?? 0) > 0;
}

export function createPublishedServer(directory) {
    const root = resolve(directory);
    if (!existsSync(join(root, 'index.html'))) {
        throw new Error(
            `serve-published: no index.html under ${root} — build the tree first with pnpm build:all.`,
        );
    }

    const compressed = new Map();

    function sendFile(request, response, file, status) {
        const ext = extname(file);
        const stat = statSync(file);
        const headers = {
            'content-type': TYPES[ext] ?? 'application/octet-stream',
            'content-length': stat.size,
            'x-content-type-options': 'nosniff',
        };
        if (status === 200) headers['cache-control'] = 'public, max-age=3600';
        let body;
        if (COMPRESSIBLE.has(ext)) {
            headers.vary = 'Accept-Encoding';
            if (acceptsGzip(request.headers['accept-encoding'])) {
                let entry = compressed.get(file);
                if (
                    !entry ||
                    entry.mtime !== stat.mtimeMs ||
                    entry.size !== stat.size
                ) {
                    entry = {
                        mtime: stat.mtimeMs,
                        size: stat.size,
                        body: gzipSync(readFileSync(file)),
                    };
                    compressed.set(file, entry);
                }
                if (entry.body.length < stat.size) {
                    body = entry.body;
                    headers['content-encoding'] = 'gzip';
                    headers['content-length'] = body.length;
                }
            }
        }
        response.writeHead(status, headers);
        if (request.method === 'HEAD') response.end();
        else if (body) response.end(body);
        else createReadStream(file).pipe(response);
    }

    return createServer((request, response) => {
        const { pathname } = new URL(request.url, 'http://127.0.0.1');
        const file = resolveFile(root, pathname);
        if (file) {
            sendFile(request, response, file, 200);
            return;
        }
        const notFound = join(root, '404.html');
        if (existsSync(notFound)) sendFile(request, response, notFound, 404);
        else {
            response.writeHead(404, {
                'content-type': 'text/html; charset=utf-8',
            });
            response.end('Not found');
        }
    });
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    const args = process.argv.slice(2);
    const flag = (name, fallback) => {
        const at = args.indexOf(name);
        return at === -1 ? fallback : args[at + 1];
    };
    const root = resolve(flag('--root', 'published'));
    const port = Number(flag('--port', '4190'));

    const server = createPublishedServer(root);
    server.listen(port, '127.0.0.1', () => {
        console.log(`serve-published: ${root} on http://127.0.0.1:${port}`);
    });
}
