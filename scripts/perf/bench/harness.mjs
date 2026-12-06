// Serves built viewer targets and synthetic IIIF fixtures to one Chromium.

import {
    cpSync,
    existsSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from '../lib.mjs';

const fromRepo = (path) => pathToFileURL(join(REPO_ROOT, path)).href;

const { fixtureMiddleware } = await import(
    fromRepo('packages/core/scripts/iiifFixturePlugin.mjs')
);
const { HEIGHT, WIDTH } = await import(
    fromRepo('packages/core/scripts/generate-grid-image.mjs')
);
const { serveDir } = await import(fromRepo('test-consumers/driver/lib.mjs'));
const { launchOptions } = await import(fromRepo('scripts/playwright-gpu.ts'));
const { chromium } = createRequire(fromRepo('test-consumers/driver/lib.mjs'))(
    '@playwright/test',
);

const ANNOTATION_COUNT = 400;

const PERF_ELEMENT =
    'packages/core/.svelte-kit/perf-dist/triiiceratops-perf-element.iife.js';

const svgImage = (fill) =>
    `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='%23${fill}'/%3E%3C/svg%3E`;

function smallManifest(origin) {
    const canvas = (n, fill) => ({
        id: `${origin}/bench/small/canvas/${n}`,
        type: 'Canvas',
        label: { en: [`Page ${n}`] },
        width: 100,
        height: 100,
        items: [
            {
                id: `${origin}/bench/small/page/${n}`,
                type: 'AnnotationPage',
                items: [
                    {
                        id: `${origin}/bench/small/annotation/${n}`,
                        type: 'Annotation',
                        motivation: 'painting',
                        body: {
                            id: svgImage(fill),
                            type: 'Image',
                            format: 'image/svg+xml',
                            width: 100,
                            height: 100,
                        },
                        target: `${origin}/bench/small/canvas/${n}`,
                    },
                ],
            },
        ],
    });
    return {
        '@context': 'http://iiif.io/api/presentation/3/context.json',
        id: `${origin}/bench/small.json`,
        type: 'Manifest',
        label: { en: ['Bench small manifest'] },
        items: [canvas(1, 'f8fafc'), canvas(2, '2563eb')],
    };
}

/**
 * `n` tiled canvases with metadata, a chapter/section TOC, and commenting annotations on canvas 0.
 * A variant `v` gets its own ids and image services, so viewers sharing a page share no caches.
 */
function tiledManifest(origin, n, v) {
    const tag = v == null ? '' : `v${v}-`;
    const base = `${origin}/bench/tiled-${tag}${n}`;
    const canvasId = (i) => `${base}/canvas/${i}`;
    const chunk = (xs, size) =>
        Array.from({ length: Math.ceil(xs.length / size) }, (_, i) =>
            xs.slice(i * size, (i + 1) * size),
        );
    const indices = Array.from({ length: n }, (_, i) => i);
    const annotations = Array.from({ length: ANNOTATION_COUNT }, (_, i) => ({
        id: `${base}/comment/${i}`,
        type: 'Annotation',
        motivation: 'commenting',
        body: {
            type: 'TextualBody',
            format: 'text/plain',
            value: `Comment ${i}: a transcription note about this region of the folio.`,
        },
        target: `${canvasId(0)}#xywh=${(i % 20) * 58},${Math.floor(i / 20) * 44},50,36`,
    }));
    return {
        '@context': 'http://iiif.io/api/presentation/3/context.json',
        id: `${origin}/bench/tiled.json?n=${n}${v == null ? '' : `&v=${v}`}`,
        type: 'Manifest',
        label: { en: [`Bench ${n}-canvas manifest`] },
        summary: { en: ['Synthetic manuscript for benchmarks.'] },
        metadata: Array.from({ length: 40 }, (_, i) => ({
            label: { en: [`Field ${i}`] },
            value: {
                en: [
                    i % 4 === 0
                        ? `<p>Rich <b>value</b> ${i} with <a href="https://example.org/${i}">a link</a>.</p>`
                        : `Plain value ${i}`,
                ],
            },
        })),
        items: indices.map((i) => {
            const service = `${origin}/iiif-fixture/c800-${tag}${i}`;
            return {
                id: canvasId(i),
                type: 'Canvas',
                label: { en: [`Folio ${i}`] },
                width: WIDTH,
                height: HEIGHT,
                items: [
                    {
                        id: `${base}/page/${i}`,
                        type: 'AnnotationPage',
                        items: [
                            {
                                id: `${base}/painting/${i}`,
                                type: 'Annotation',
                                motivation: 'painting',
                                body: {
                                    id: `${service}/full/max/0/default.png`,
                                    type: 'Image',
                                    format: 'image/png',
                                    width: WIDTH,
                                    height: HEIGHT,
                                    service: [
                                        {
                                            id: service,
                                            type: 'ImageService3',
                                            profile: 'level2',
                                        },
                                    ],
                                },
                                target: canvasId(i),
                            },
                        ],
                    },
                ],
                ...(i === 0
                    ? {
                          annotations: [
                              {
                                  id: `${base}/comments/0`,
                                  type: 'AnnotationPage',
                                  items: annotations,
                              },
                          ],
                      }
                    : {}),
            };
        }),
        structures: chunk(indices, 20).map((chapter, c) => ({
            id: `${base}/range/${c}`,
            type: 'Range',
            label: { en: [`Chapter ${c + 1}`] },
            items: chunk(chapter, 5).map((section, s) => ({
                id: `${base}/range/${c}/${s}`,
                type: 'Range',
                label: { en: [`Section ${c + 1}.${s + 1}`] },
                items: section.map((i) => ({
                    id: canvasId(i),
                    type: 'Canvas',
                })),
            })),
        })),
    };
}

const MANIFESTS = { small: smallManifest, tiled: tiledManifest };

/** The fixture renders every tile on demand; all c800 services share one picture, so cache by request tail. */
function benchMiddleware() {
    const fixtures = fixtureMiddleware();
    const tiles = new Map();
    return (req, res, next) => {
        const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
        const path = url.pathname;
        const manifest = /^\/bench\/(\w+)\.json$/.exec(path);
        if (manifest && MANIFESTS[manifest[1]]) {
            const n = Number(url.searchParams.get('n') ?? 800);
            const v = url.searchParams.get('v');
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify(MANIFESTS[manifest[1]](url.origin, n, v)));
            return;
        }
        const tile = /^\/iiif-fixture\/c800-[^/]+\/(.+\/.+\/.+\/.+)$/.exec(
            path,
        );
        if (!tile) return fixtures(req, res, next);
        const hit = tiles.get(tile[1]);
        if (hit) {
            res.statusCode = hit.status;
            for (const [k, v] of hit.headers) res.setHeader(k, v);
            res.end(hit.body);
            return;
        }
        const headers = [];
        const setHeader = res.setHeader.bind(res);
        res.setHeader = (k, v) => (headers.push([k, v]), setHeader(k, v));
        const end = res.end.bind(res);
        res.end = (body) => {
            tiles.set(tile[1], { status: res.statusCode, headers, body });
            return end(body);
        };
        fixtures(req, res, next);
    };
}

const PAGE_STYLE =
    'html,body{margin:0;height:100%}#stage{position:absolute;inset:0}';

function indexPage() {
    return `<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><title>bench</title>
<style>${PAGE_STYLE}</style>
<script src="/element.js"></script>
<script src="/bench-page.js"></script>
</head><body><div id="stage"></div></body></html>`;
}

function bootPage() {
    return `<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><title>boot</title>
<script>window.__t0 = performance.now();</script>
<script src="/element.js"></script>
<script>window.__t1 = performance.now(); window.__defined = !!customElements.get('triiiceratops-viewer');</script>
</head><body></body></html>`;
}

export function perfElementPath(root) {
    const file = join(root, PERF_ELEMENT);
    if (!existsSync(file))
        throw new Error(`missing ${file} (run build:perf-element)`);
    return file;
}

/** One served web root per target; separate origins keep caches and storage apart. */
export async function startTarget({ name, element }) {
    const webRoot = mkdtempSync(join(tmpdir(), `tri-bench-${name}-`));
    cpSync(element, join(webRoot, 'element.js'));
    cpSync(
        new URL('./page.js', import.meta.url),
        join(webRoot, 'bench-page.js'),
    );
    writeFileSync(join(webRoot, 'index.html'), indexPage());
    writeFileSync(join(webRoot, 'boot.html'), bootPage());
    writeFileSync(
        join(webRoot, 'blank.html'),
        '<!doctype html><title>blank</title>',
    );
    const server = await serveDir(webRoot, { middleware: benchMiddleware() });
    return {
        baseURL: server.baseURL,
        async close() {
            await server.close();
            rmSync(webRoot, { recursive: true, force: true });
        },
    };
}

export async function launchBrowser() {
    return chromium.launch(launchOptions('chromium'));
}
