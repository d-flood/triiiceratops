// In-page helpers shared by every target, so both builds run identical driver code.

window.bench = (() => {
    const raf = () => new Promise((r) => requestAnimationFrame(() => r()));

    async function until(predicate, timeout = 30000, what = 'condition') {
        const end = performance.now() + timeout;
        for (;;) {
            const value = predicate();
            if (value) return value;
            if (performance.now() > end) throw new Error(`timed out: ${what}`);
            await raf();
        }
    }

    /** Resolves after the frame that follows the current task has been produced. */
    const nextPaint = () =>
        new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

    function create({ manifest, config, theme = 'light' }) {
        const el = document.createElement('triiiceratops-viewer');
        if (config) el.setAttribute('config', JSON.stringify(config));
        el.setAttribute('theme', theme);
        el.setAttribute('manifest-id', manifest);
        el.style.cssText = 'display:block;width:100%;height:100%;min-width:0';
        return el;
    }

    /** Inserts all viewers in one task, as a near-square grid filling the stage. */
    function mountGrid(list) {
        const stage = document.getElementById('stage');
        const cols = Math.ceil(Math.sqrt(list.length));
        const rows = Math.ceil(list.length / cols);
        stage.style.cssText = `display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr))`;
        stage.replaceChildren();
        const els = list.map(create);
        const t0 = performance.now();
        stage.append(...els);
        window.els = els;
        window.el = els[0];
        return { els, t0 };
    }

    function mount(opts) {
        const {
            els: [el],
            t0,
        } = mountGrid([opts]);
        return { el, t0 };
    }

    function unmountAll() {
        document.getElementById('stage').replaceChildren();
        window.el = null;
        window.els = null;
    }

    const root = (el = window.el) => el.shadowRoot;

    const renderer = (el = window.el) =>
        root(el)?.querySelector('[data-testid="canvas-renderer-surface"]')
            ?.__triiiceratopsRenderer;

    const firstPaint = (el, t0) =>
        until(
            () => renderer(el)?.firstContentPaintAt(),
            30000,
            'first content paint',
        ).then((at) => at - t0);

    /** Waits until every mounted renderer is idle and no tile request moved for `quietMs`. */
    async function settle(quietMs = 150, timeout = 60000) {
        const handles = await until(
            () => {
                const hs = window.els.map((el) => renderer(el));
                return hs.every(Boolean) && hs;
            },
            timeout,
            'renderer',
        );
        const requests = () =>
            handles.reduce((sum, h) => sum + h.getStats().tileRequestCount, 0);
        const end = performance.now() + timeout;
        let last = requests();
        let quietSince = performance.now();
        while (performance.now() < end) {
            await raf();
            const now = requests();
            if (now !== last) {
                last = now;
                quietSince = performance.now();
            } else if (
                performance.now() - quietSince > quietMs &&
                !handles.some((h) => h.isMoving())
            ) {
                return;
            }
        }
        throw new Error('renderer never settled');
    }

    /** Frame intervals and long tasks between start() and stop(). */
    function recorder() {
        const stamps = [];
        const longTasks = [];
        let running = true;
        const tick = (t) => {
            stamps.push(t);
            if (running) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        const observer = new PerformanceObserver((list) => {
            for (const e of list.getEntries()) longTasks.push(e.duration);
        });
        observer.observe({ type: 'longtask' });
        const t0 = performance.now();
        return {
            stop() {
                running = false;
                for (const e of observer.takeRecords())
                    longTasks.push(e.duration);
                observer.disconnect();
                const wallMs = performance.now() - t0;
                const gaps = stamps.slice(1).map((t, i) => t - stamps[i]);
                gaps.sort((a, b) => a - b);
                const q = (p) =>
                    gaps.length
                        ? gaps[
                              Math.min(
                                  gaps.length - 1,
                                  Math.floor(p * gaps.length),
                              )
                          ]
                        : 0;
                return {
                    wallMs,
                    frames: gaps.length,
                    frameP50Ms: q(0.5),
                    frameP95Ms: q(0.95),
                    frameMaxMs: gaps.at(-1) ?? 0,
                    jankFrames: gaps.filter((g) => g > 34).length,
                    longTaskMs: longTasks.reduce((s, d) => s + d, 0),
                    blockingMs: longTasks.reduce(
                        (s, d) => s + Math.max(0, d - 50),
                        0,
                    ),
                };
            },
        };
    }

    return {
        raf,
        until,
        nextPaint,
        mount,
        mountGrid,
        unmountAll,
        root,
        renderer,
        firstPaint,
        settle,
        recorder,
    };
})();
