import { h, svg } from '../dom.js';
import { computed, effect, getCtx, onCleanup } from '../reactive.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { isFullCanvasAnnotation } from '../utils/annotationAdapter.js';
import { isAnnotationEditorOpen } from '../utils/annotationEditing.js';
import { collectCanvasAnnotations } from '../utils/canvasAnnotations.js';
import { getAnnotationId } from '../utils/iiifIds.js';

export function AnnotationOverlay(opts: {
    showConnectors?: () => boolean;
}): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;

    const annos = computed(() =>
        collectCanvasAnnotations({
            manifestId: vs.manifestId,
            canvasIds: vs.annotatableCanvasIds,
            getAnnotations: (mid, cid) => vs.getAnnotations(mid, cid),
            searchAnnotations: vs.showSearchPanel ? vs.searchAnnotations : [],
        }).flatMap((e) => e.annotations),
    );
    const edOpen = computed(() => isAnnotationEditorOpen(vs.pluginMenuButtons));

    effect(() => {
        const ids = annos
            .get()
            .filter((a: any) => !a.isSearchHit)
            .map(getAnnotationId)
            .filter(Boolean);
        if (
            !(vs.showAnnotations || edOpen.get()) ||
            vs.annotationVisibilityTouched ||
            !ids.length
        )
            return;
        if (!ids.every((id) => vs.visibleAnnotationIds.has(id)))
            vs.showVisibleCanvasAnnotations();
    });

    const connected = computed(() => {
        const out: string[] = [];
        for (const id of [vs.activeAnnotationId, vs.hoveredAnnotationId]) {
            if (!id || out.includes(id)) continue;
            const a = annos.get().find((x: any) => getAnnotationId(x) === id);
            if (!a || !isFullCanvasAnnotation(a)) out.push(id);
        }
        return out;
    });

    const anchor = h('div', 'root-node-anchor');
    const paths = ['casing-line', 'casing-dot', 'ink-line', 'ink-dot'].map(
        (c) => svg('path', c),
    );
    const overlay = svg('svg', { class: 'connecting-lines' }, ...paths);

    const setLines = (ls: [number, number, number, number][]) => {
        if (!ls.length) {
            overlay.remove();
            return;
        }
        const lp = ls.map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join('');
        const dp = ls
            .map(([a, b, c, d]) => `M${a} ${b}L${a} ${b}M${c} ${d}L${c} ${d}`)
            .join('');
        paths.forEach((p, i) => p.setAttribute('d', i % 2 ? dp : lp));
        if (!overlay.parentNode && anchor.parentNode) {
            anchor.parentNode.insertBefore(overlay, anchor);
        }
    };
    onCleanup(() => overlay.remove());

    effect(() => {
        const ids = connected.get();
        if ((opts.showConnectors && !opts.showConnectors()) || !ids.length) {
            setLines([]);
            return;
        }
        void annos.get();
        void vs.visibleAnnotationIds.size;

        const nr = anchor.getRootNode();
        const root: Document | ShadowRoot =
            nr instanceof Document || nr instanceof ShadowRoot ? nr : document;
        let pending = false;
        let dead = false;
        let obs: Element[] = [];
        const viewerEl =
            anchor.closest('#triiiceratops-viewer') ||
            root.getElementById('triiiceratops-viewer');
        const cache = new Map<string, [HTMLElement | null, Element[]]>();

        const sched = () => {
            if (pending) return;
            pending = true;
            queueMicrotask(() => {
                pending = false;
                if (!dead) update();
            });
        };
        const ro = new ResizeObserver(sched);

        function update() {
            const next: [number, number, number, number][] = [];
            const seen: Element[] = [];
            const vr0 = viewerEl?.getBoundingClientRect();
            const ox = vr0?.left ?? 0;
            const oy = vr0?.top ?? 0;
            for (const id of ids) {
                let hit = cache.get(id);
                if (
                    !hit?.[0]?.isConnected ||
                    !hit[1].length ||
                    !hit[1].every((v) => v.isConnected)
                ) {
                    hit = [
                        root.getElementById(`annotation-list-item-${id}`),
                        Array.from(
                            root.querySelectorAll(
                                `[data-annotation-id="${CSS.escape(id)}"]`,
                            ),
                        ),
                    ];
                    cache.set(id, hit);
                }
                const [item, vis] = hit;
                if (!item || !vis.length) continue;
                const lr = item.getBoundingClientRect();
                seen.push(item, ...vis);
                const right = vr0
                    ? lr.left + lr.width / 2 > vr0.left + vr0.width / 2
                    : lr.left > window.innerWidth / 2;
                const sx = (right ? lr.left : lr.right) - ox;
                const sy = lr.top + lr.height / 2 - oy;
                for (const v of vis) {
                    const vr = v.getBoundingClientRect();
                    next.push([
                        sx,
                        sy,
                        vr.left + vr.width / 2 - ox,
                        vr.top + vr.height / 2 - oy,
                    ]);
                }
            }
            const want = next.length && viewerEl ? [...seen, viewerEl] : seen;
            if (
                want.length !== obs.length ||
                !want.every((e, i) => e === obs[i])
            ) {
                ro.disconnect();
                obs = want;
                for (const e of want) ro.observe(e);
            }
            setLines(next);
        }

        update();
        root.addEventListener('scroll', sched, true);
        window.addEventListener('resize', sched);
        const unsub = vs.subscribeFrame(sched);
        return () => {
            root.removeEventListener('scroll', sched, true);
            window.removeEventListener('resize', sched);
            unsub();
            ro.disconnect();
            dead = true;
        };
    });

    return anchor;
}
