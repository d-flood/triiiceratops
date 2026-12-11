import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPublishedServer } from '../../scripts/serve-published.mjs';

const text = '<p>Prerendered viewer</p>'.repeat(300);
let root: string;

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'published-server-'));
    writeFileSync(join(root, 'index.html'), text);
    writeFileSync(join(root, 'style.css'), text);
    writeFileSync(join(root, 'app.js'), text);
    writeFileSync(join(root, 'font.woff2'), text);
    writeFileSync(join(root, 'image.jpg'), text);
    writeFileSync(join(root, '404.html'), text);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

async function request(path: string, encoding?: string, method = 'GET') {
    const server = createPublishedServer(root);
    const response = Object.assign(new PassThrough(), {
        writeHead:
            vi.fn<
                (
                    status: number,
                    headers: Record<string, string | number>,
                ) => void
            >(),
    });
    const chunks: Buffer[] = [];
    response.on('data', (chunk: Buffer) => chunks.push(chunk));

    const end = once(response, 'end');
    server.emit(
        'request',
        { url: path, method, headers: { 'accept-encoding': encoding } },
        response,
    );
    await end;

    const [status, headers] = response.writeHead.mock.calls[0];
    return { status, headers, body: Buffer.concat(chunks) };
}

describe('published static server', () => {
    it.each(['/', '/style.css', '/app.js', '/missing/'])(
        'compresses %s when gzip is accepted',
        async (url) => {
            const { headers, body, status } = await request(url, 'br, gzip');
            expect(status).toBe(url === '/missing/' ? 404 : 200);
            expect(headers['content-encoding']).toBe('gzip');
            expect(headers.vary).toBe('Accept-Encoding');
            expect(headers['content-length']).toBe(body.length);
            expect(body.length).toBeLessThan(text.length);
            expect(gunzipSync(body).toString()).toBe(text);
        },
    );

    it.each([undefined, 'br', 'gzip;q=0, *;q=1'])(
        'preserves identity for %s',
        async (encoding) => {
            const { headers, body } = await request('/', encoding);
            expect(headers['content-encoding']).toBeUndefined();
            expect(headers.vary).toBe('Accept-Encoding');
            expect(headers['content-length']).toBe(body.length);
            expect(body.toString()).toBe(text);
        },
    );

    it.each(['/image.jpg', '/font.woff2'])(
        'does not recompress %s',
        async (url) => {
            const { headers, body } = await request(url, 'gzip');
            expect(headers['content-encoding']).toBeUndefined();
            expect(body.toString()).toBe(text);
        },
    );

    it('reports the compressed representation for HEAD without sending a body', async () => {
        const get = await request('/', 'gzip');
        const head = await request('/', 'gzip', 'HEAD');
        expect(head.headers).toEqual(get.headers);
        expect(head.body.length).toBe(0);
    });
});
