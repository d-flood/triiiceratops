// Benchmark scenarios. `run` returns in-page metrics; the runner adds CDP main-thread deltas.
// `core` runs by default; `extended` (renderer sweeps, fixed-duration) needs --all or --scenarios.
/* global bench */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib.mjs';
import { median } from './report.mjs';

const DE_MESSAGES = JSON.parse(
    readFileSync(
        join(REPO_ROOT, 'packages/core/src/lib/messages/de.json'),
        'utf8',
    ),
);

const tiled = (n = 800, v) =>
    `/bench/tiled.json?n=${n}${v == null ? '' : `&v=${v}`}`;
const LARGE = tiled(800);
const GALLERY = { gallery: { open: true, dockPosition: 'bottom' } };
const ALL_PANELS = {
    ...GALLERY,
    structures: { open: true },
    information: { open: true },
    annotations: { open: true },
};
const PANELS = {
    Information: 'button[aria-label="Toggle Information"]',
    Toc: 'button[aria-label="Toggle Table of Contents"]',
    Search: 'button[aria-label="Toggle Search"]',
    Annotations: 'button[aria-label*="Annotations ("]',
};

/** Mounts, waits for first content paint and tile quiescence. */
const mountSettled = (page, opts) =>
    page.evaluate(async (o) => {
        const { el, t0 } = bench.mount(o);
        await bench.firstPaint(el, t0);
        await bench.settle();
    }, opts);

/** Times each UI op: sync = handler + microtasks + style/layout; paint = until the next frame is out. */
const timedOps = (page, ops) =>
    page.evaluate(async (list) => {
        const drain = () =>
            new Promise((r) => {
                const c = new MessageChannel();
                c.port1.onmessage = () => r();
                c.port2.postMessage(0);
            });
        const el = window.el;
        const act = {
            click: (sel) => {
                const b = el.shadowRoot.querySelector(sel);
                if (!b) throw new Error(`missing ${sel}`);
                b.click();
            },
            theme: (v) => (el.theme = v),
            themeAll: (v) => {
                for (const x of window.els) x.theme = v;
            },
            locale: (v) => el.viewerState.setLocale(v),
        };
        const out = [];
        for (const [kind, arg, tag] of list) {
            const t0 = performance.now();
            act[kind](arg);
            await drain();
            el.shadowRoot.firstElementChild?.getBoundingClientRect();
            const sync = performance.now() - t0;
            await bench.nextPaint();
            out.push({ tag, sync, paint: performance.now() - t0 });
            await bench.raf();
        }
        return out;
    }, ops);

const opStats = (samples) => ({
    opSyncMs: median(samples.map((s) => s.sync)),
    opPaintMs: median(samples.map((s) => s.paint)),
    opMaxSyncMs: Math.max(...samples.map((s) => s.sync)),
});

const firstTile = (n) => ({
    name: `first_tile_${n}`,
    description: `${n}-canvas tiled manifest: insert → first tile painted (heap after settle + GC)`,
    primary: 'firstTileMs',
    gc: true,
    run: (page) =>
        page.evaluate(async (manifest) => {
            const { el, t0 } = bench.mount({ manifest });
            const firstTileMs = await bench.firstPaint(el, t0);
            await bench.settle();
            return { firstTileMs };
        }, tiled(n)),
});

/** Alternating 800- and 1-canvas manifests, each with its own ids and image services. */
const viewers = (n) =>
    Array.from({ length: n }, (_, i) => ({
        manifest: tiled(i % 2 ? 1 : 800, i),
    }));

const mountGridSettled = (page, list) =>
    page.evaluate(async (l) => {
        const { els, t0 } = bench.mountGrid(l);
        await Promise.all(els.map((el) => bench.firstPaint(el, t0)));
        await bench.settle();
    }, list);

const multiViewer = (n) => ({
    name: `multi_viewer_${n}`,
    description: `${n} viewer(s) in a grid on one page (alternating 800-/1-canvas manifests): insert → every first tile`,
    primary: 'allTilesMs',
    gc: true,
    run: (page) =>
        page.evaluate(async (list) => {
            const { els, t0 } = bench.mountGrid(list);
            const times = await Promise.all(
                els.map((el) => bench.firstPaint(el, t0)),
            );
            await bench.settle();
            times.sort((a, b) => a - b);
            return {
                allTilesMs: times.at(-1),
                firstTileMs: times[0],
            };
        }, viewers(n)),
});

const CORE = [
    {
        name: 'boot',
        description: 'Parse + compile + evaluate the element bundle',
        primary: 'evalMs',
        page: '/blank.html',
        async run(page, { baseURL }) {
            await page.goto(`${baseURL}/boot.html`, { waitUntil: 'load' });
            return page.evaluate(() => {
                const r = performance
                    .getEntriesByType('resource')
                    .find((e) => e.name.endsWith('/element.js'));
                if (!window.__defined) throw new Error('element not defined');
                return { evalMs: window.__t1 - r.responseEnd };
            });
        },
    },
    ...[1, 100, 800, 3000].map(firstTile),
    ...[1, 4, 12].map(multiViewer),
    {
        name: 'panels_at_mount',
        description:
            '800 canvases with gallery, TOC, information and 400-row annotation panel open from config',
        primary: 'firstTileMs',
        gc: true,
        run: (page) =>
            page.evaluate(
                async ({ manifest, config }) => {
                    const { el, t0 } = bench.mount({ manifest, config });
                    const firstTileMs = await bench.firstPaint(el, t0);
                    await bench.until(
                        () =>
                            el.shadowRoot.querySelector(
                                '[id^="annotation-list-item-"]',
                            ),
                        30000,
                        'annotation rows',
                    );
                    const panelsMs = performance.now() - t0;
                    await bench.settle();
                    return { firstTileMs, panelsMs };
                },
                { manifest: LARGE, config: ALL_PANELS },
            ),
    },
    {
        name: 'panel_open',
        description:
            'Open then close Information, TOC, Search, Annotations (3 rounds) on 800 canvases',
        primary: 'openMs',
        setup: (page) => mountSettled(page, { manifest: LARGE }),
        async run(page) {
            const ops = [];
            for (let r = 0; r < 3; r++) {
                for (const [name, sel] of Object.entries(PANELS)) {
                    ops.push(['click', sel, `open${name}`]);
                    ops.push(['click', sel, 'close']);
                }
            }
            const samples = await timedOps(page, ops);
            const sync = (pred) =>
                median(samples.filter((s) => pred(s.tag)).map((s) => s.sync));
            return {
                openMs: sync((t) => t !== 'close'),
                closeMs: sync((t) => t === 'close'),
                ...Object.fromEntries(
                    Object.keys(PANELS).map((n) => [
                        `open${n}Ms`,
                        sync((t) => t === `open${n}`),
                    ]),
                ),
                openPaintMs: median(
                    samples
                        .filter((s) => s.tag !== 'close')
                        .map((s) => s.paint),
                ),
            };
        },
    },
    {
        name: 'navigate',
        description: '15× Next Canvas on 800 canvases with gallery + TOC open',
        primary: 'opSyncMs',
        setup: (page) =>
            mountSettled(page, {
                manifest: LARGE,
                config: { ...GALLERY, structures: { open: true } },
            }),
        run: async (page) =>
            opStats(
                await timedOps(
                    page,
                    Array.from({ length: 15 }, () => [
                        'click',
                        'button[aria-label="Next Canvas"]',
                    ]),
                ),
            ),
    },
    {
        name: 'theme_switch',
        description:
            'Toggle light/dark 8× with gallery, TOC and information open',
        primary: 'opSyncMs',
        setup: (page) =>
            mountSettled(page, {
                manifest: LARGE,
                config: {
                    ...GALLERY,
                    structures: { open: true },
                    information: { open: true },
                },
            }),
        run: async (page) =>
            opStats(
                await timedOps(
                    page,
                    Array.from({ length: 8 }, (_, i) => [
                        'theme',
                        i % 2 ? 'light' : 'dark',
                    ]),
                ),
            ),
    },
    {
        name: 'multi_viewer_theme',
        description: 'Toggle light/dark 6× on all 12 viewers of a page at once',
        primary: 'opSyncMs',
        setup: (page) => mountGridSettled(page, viewers(12)),
        run: async (page) =>
            opStats(
                await timedOps(
                    page,
                    Array.from({ length: 6 }, (_, i) => [
                        'themeAll',
                        i % 2 ? 'light' : 'dark',
                    ]),
                ),
            ),
    },
    {
        name: 'mount_cycle',
        description:
            'Mount/unmount the 800-canvas viewer with gallery 5×; retained growth per cycle after GC',
        primary: 'heapGrowthKB',
        async run(page, { cdp }) {
            const snapshot = async () => {
                await cdp.send('HeapProfiler.collectGarbage');
                const { metrics } = await cdp.send('Performance.getMetrics');
                return Object.fromEntries(
                    metrics.map((x) => [x.name, x.value]),
                );
            };
            let first;
            const cycleMs = [];
            for (let i = 0; i < 5; i++) {
                cycleMs.push(
                    await page.evaluate(
                        async ({ manifest, config }) => {
                            const { el, t0 } = bench.mount({
                                manifest,
                                config,
                            });
                            await bench.firstPaint(el, t0);
                            await bench.settle();
                            const ms = performance.now() - t0;
                            bench.unmountAll();
                            await bench.raf();
                            return ms;
                        },
                        { manifest: LARGE, config: GALLERY },
                    ),
                );
                if (i === 0) first = await snapshot();
            }
            const last = await snapshot();
            const per = (k) => (last[k] - first[k]) / 4;
            return {
                heapGrowthKB: per('JSHeapUsedSize') / 1024,
                nodeGrowth: per('Nodes'),
                listenerGrowth: per('JSEventListeners'),
                cycleMs: median(cycleMs),
            };
        },
    },
];

const EXTENDED = [
    {
        name: 'first_image',
        description:
            '2-canvas static (non-tiled) manifest: insert → first image painted',
        primary: 'firstImageMs',
        run: (page) =>
            page.evaluate(async () => {
                const { el, t0 } = bench.mount({
                    manifest: '/bench/small.json',
                });
                return { firstImageMs: await bench.firstPaint(el, t0) };
            }),
    },
    {
        name: 'locale_switch',
        description: 'Toggle en/de 8× with gallery, TOC and information open',
        primary: 'opSyncMs',
        setup: (page) =>
            mountSettled(page, {
                manifest: LARGE,
                config: {
                    ...GALLERY,
                    structures: { open: true },
                    information: { open: true },
                    messages: { de: DE_MESSAGES },
                },
            }),
        run: async (page) =>
            opStats(
                await timedOps(
                    page,
                    Array.from({ length: 8 }, (_, i) => [
                        'locale',
                        i % 2 ? 'en' : 'de',
                    ]),
                ),
            ),
    },
    {
        name: 'gallery_scroll',
        description:
            'Scroll the 800-thumbnail gallery 400 px per frame for 120 frames',
        primary: 'taskMs',
        setup: (page) =>
            mountSettled(page, { manifest: LARGE, config: GALLERY }),
        run: (page) =>
            page.evaluate(async () => {
                const scroller = bench.root().querySelector('.gallery-content');
                const rec = bench.recorder();
                for (let i = 0; i < 120; i++) {
                    scroller.scrollLeft += 400;
                    await bench.raf();
                }
                return rec.stop();
            }),
    },
    {
        name: 'pan_zoom',
        description:
            'Trusted wheel zoom-in, drag pan, wheel zoom-out on a tiled canvas',
        primary: 'taskMs',
        setup: (page) => mountSettled(page, { manifest: LARGE }),
        async run(page) {
            const box = await page.evaluate(() => {
                const r = bench
                    .root()
                    .querySelector('[data-testid="canvas-renderer-surface"]')
                    .getBoundingClientRect();
                window.__rec = bench.recorder();
                return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
            });
            const frame = () => page.evaluate(() => bench.raf());
            await page.mouse.move(box.x, box.y);
            for (let i = 0; i < 12; i++) {
                await page.mouse.wheel(0, -120);
                await frame();
            }
            await page.mouse.down();
            for (let i = 0; i < 40; i++) {
                await page.mouse.move(
                    box.x + (i % 20) * 12 - 120,
                    box.y + i * 4 - 80,
                );
                await frame();
            }
            await page.mouse.up();
            for (let i = 0; i < 12; i++) {
                await page.mouse.wheel(0, 120);
                await frame();
            }
            return page.evaluate(async () => {
                await bench.settle();
                return window.__rec.stop();
            });
        },
    },
    {
        name: 'continuous_flick',
        description:
            'Continuous mode: sweep the 800-canvas strip in 160 settled setView steps',
        primary: 'taskMs',
        gc: true,
        setup: (page) =>
            mountSettled(page, {
                manifest: LARGE,
                config: { viewingMode: 'continuous' },
            }),
        run: (page) =>
            page.evaluate(async () => {
                const handle = bench.renderer();
                await handle.fit();
                const world = handle.getView();
                const width = world.width / world.scale;
                const left = world.centre.x - width / 2;
                const scale = 810 / Math.sqrt(1200 * 900);
                const rec = bench.recorder();
                for (let i = 1; i <= 160; i++) {
                    await handle.setView({
                        centre: {
                            x: left + (width * i) / 160,
                            y: world.centre.y,
                        },
                        scale,
                    });
                }
                const stats = rec.stop();
                await bench.settle();
                return {
                    ...stats,
                    residentTiles: handle.getStats().residentTileCount,
                };
            }),
    },
    {
        name: 'resize',
        description:
            'Shrink and regrow the viewer 10 px per frame (120 frames) with gallery + TOC',
        primary: 'taskMs',
        setup: (page) =>
            mountSettled(page, {
                manifest: LARGE,
                config: { ...GALLERY, structures: { open: true } },
            }),
        run: (page) =>
            page.evaluate(async () => {
                const rec = bench.recorder();
                for (let i = 0; i < 120; i++) {
                    window.el.style.width = `${1280 - 10 * (i < 60 ? i : 120 - i)}px`;
                    await bench.raf();
                }
                return rec.stop();
            }),
    },
    {
        name: 'annotations',
        description:
            'Hover 12 annotation rows, then pan with 400 overlay shapes visible',
        primary: 'hoverMs',
        setup: (page) =>
            mountSettled(page, {
                manifest: LARGE,
                config: { annotations: { open: true } },
            }),
        async run(page) {
            const rows = await page.evaluate(() =>
                [
                    ...bench
                        .root()
                        .querySelectorAll('[id^="annotation-list-item-"]'),
                ]
                    .slice(0, 12)
                    .map((r) => {
                        const b = r.getBoundingClientRect();
                        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
                    }),
            );
            if (rows.length < 12) throw new Error('annotation rows missing');
            const hover = [];
            for (const { x, y } of rows) {
                const t0 = await page.evaluate(() => performance.now());
                await page.mouse.move(x, y);
                hover.push(
                    await page.evaluate(async (start) => {
                        await bench.nextPaint();
                        return performance.now() - start;
                    }, t0),
                );
            }
            await page.mouse.move(5, 5);
            const pan = await page.evaluate(async () => {
                const handle = bench.renderer();
                const v = handle.getView();
                const rec = bench.recorder();
                for (let i = 1; i <= 60; i++) {
                    await handle.setView({
                        centre: {
                            x: v.centre.x + Math.sin(i / 6) * 200,
                            y: v.centre.y,
                        },
                        scale: v.scale * 1.5,
                    });
                }
                return rec.stop();
            });
            return {
                hoverMs: median(hover),
                panFrameP95Ms: pan.frameP95Ms,
                panWallMs: pan.wallMs,
            };
        },
    },
];

export const SCENARIOS = [
    ...CORE.map((s) => ({ group: 'core', ...s })),
    ...EXTENDED.map((s) => ({ group: 'extended', ...s })),
];
