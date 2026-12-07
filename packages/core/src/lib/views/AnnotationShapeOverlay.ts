import { cx, h, show, svg } from '../dom.js';
import { computed, effect, getCtx, signal, untrack } from '../reactive.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { parseAnnotations } from '../utils/annotationAdapter.js';
import { isAnnotationEditorOpen } from '../utils/annotationEditing.js';
import {
    placePreparedShapes,
    prepareAnnotationShapes,
    shapeContainsPoint,
    type ScreenRect,
    type ShapeCommon,
    type ShapePlacement,
} from '../utils/annotationShapes.js';
import { collectCanvasAnnotations } from '../utils/canvasAnnotations.js';
import type { CanvasImageSpaceDimensions } from '../utils/canvasImageSpace.js';
import { getCanvasId } from '../utils/iiifIds.js';
import {
    DEFAULT_POINT_DIAMETER,
    observePointDiameter,
} from '../utils/pointMarker.js';
import { resolveCanvasImage } from '../utils/resolveCanvasImage.js';

const EDIT_CLS: Record<ShapePlacement['type'], string> = {
    RECTANGLE: 'anno-rect',
    POLYGON: 'anno-polygon-btn',
    POINT: 'anno-point',
};
const tipSide = (x: number, y: number) =>
    y < 72
        ? 'bottom'
        : x > window.innerWidth - 160
          ? 'left'
          : x < 160
            ? 'right'
            : 'top';

interface ShapeNode {
    e: HTMLElement;
    p?: SVGPolygonElement;
    f?: HTMLElement;
    ed: boolean;
    t: ShapePlacement['type'];
}

export function AnnotationShapeOverlay(): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;

    let ptSize = DEFAULT_POINT_DIAMETER;
    const roTip = signal<{
        id: string;
        t: string;
        x: number;
        y: number;
        s: string;
    } | null>(null);
    const edOpen = computed(() => isAnnotationEditorOpen(vs.pluginMenuButtons));

    const canvasAnnos = computed(() =>
        collectCanvasAnnotations({
            manifestId: vs.manifestId,
            canvasIds: vs.annotatableCanvasIds,
            getAnnotations: (mid, cid) => vs.getAnnotations(mid, cid),
            searchAnnotations: vs.showSearchPanel ? vs.searchAnnotations : [],
        }),
    );
    // Kept apart from `shown` so visibility changes filter without re-parsing.
    const parsed = computed(() =>
        canvasAnnos
            .get()
            .flatMap((e) =>
                parseAnnotations(
                    e.annotations,
                    e.searchHitIds,
                    e.canvasId,
                    vs.activeLocale,
                ),
            ),
    );
    const shown = computed(() => {
        const req = vs.showAnnotations || edOpen.get();
        if (!req && !canvasAnnos.get().some((e) => e.searchHitIds.size > 0))
            return [];
        const editing = vs.annotationEditBus.activeEditAnnotationId;
        return parsed
            .get()
            .filter(
                (a) =>
                    (a.isSearchHit ||
                        (req &&
                            vs.visibleAnnotationIds.has(
                                a.sourceAnnotationId,
                            ))) &&
                    a.sourceAnnotationId !== editing,
            );
    });
    const imgDims = computed(() => {
        const map = new Map<string, CanvasImageSpaceDimensions>();
        const mid = vs.manifestId;
        const ca = canvasAnnos.get();
        if (!mid || !ca.length) return map;
        const want = new Set(ca.map((e) => e.canvasId));
        for (const cv of vs.getCanvases(mid)) {
            const id = getCanvasId(cv);
            if (!id || !want.has(id)) continue;
            const r = resolveCanvasImage(cv);
            if (
                r &&
                typeof r.resourceWidth === 'number' &&
                typeof r.resourceHeight === 'number'
            ) {
                map.set(id, {
                    canvasWidth: r.canvasWidth,
                    canvasHeight: r.canvasHeight,
                    imageWidth: r.resourceWidth,
                    imageHeight: r.resourceHeight,
                });
            }
        }
        return map;
    });
    const prepared = computed(() =>
        prepareAnnotationShapes(
            shown.get(),
            (cid) => (cid && imgDims.get().get(cid)) || null,
        ),
    );

    let placements: (ShapePlacement | null)[] = [];
    const nodes = new Map<string, ShapeNode>();

    const isDrawn = (s: ShapeCommon) =>
        !s.isFullCanvasTarget ||
        vs.hoveredAnnotationId === s.annotationId ||
        vs.activeAnnotationId === s.annotationId;

    const hitAt = (
        x: number,
        y: number,
        ok: (s: ShapeCommon) => boolean,
    ): ShapeCommon | null => {
        const ls = prepared.peek();
        for (let i = ls.length - 1; i >= 0; i--) {
            const s = ls[i].common;
            const p = placements[i];
            if (p && ok(s) && shapeContainsPoint(p, x, y, ptSize)) return s;
        }
        return null;
    };
    const reqEdit = (id: string, e: Event) => {
        if (!edOpen.peek()) return;
        e.stopPropagation();
        vs.annotationEditBus.requestEdit(id);
    };

    const root = h('div', {
        class: 'anno-shape-layer',
        'data-testid': 'annotation-shapes',
    });

    const eachDrawn = (
        fn: (r: ShapeNode, p: ShapePlacement, s: ShapeCommon) => void,
    ) => {
        const ls = prepared.peek();
        let prev: Node | null = null;
        for (let i = 0; i < ls.length; i++) {
            const s = ls[i].common;
            const r = nodes.get(s.id);
            if (!r) continue;
            const p = placements[i];
            if (!p || !isDrawn(s)) {
                r.e.remove();
                continue;
            }
            // DOM order sets stacking and Tab order.
            const at: Node | null = prev ? prev.nextSibling : root.firstChild;
            if (r.e !== at) root.insertBefore(r.e, at);
            prev = r.e;
            fn(r, p, s);
        }
    };

    const syncVis = () => {
        const hid = roTip.peek()?.id;
        const aid = vs.activeAnnotationId;
        eachDrawn((r, _p, s) => {
            const act = aid === s.annotationId;
            const hov = !r.ed && hid === s.id;
            if (r.ed && r.t !== 'POLYGON') r.e.classList.toggle('active', act);
            const tgl = (el?: Element) => {
                el?.classList.toggle('hovered', hov);
                el?.classList.toggle('active', act);
            };
            tgl(r.p);
            tgl(r.f);
        });
    };

    const toScreen = (pt: { x: number; y: number }, cid: string | null) =>
        vs.canvasToScreen(pt, cid ?? undefined);
    const place = (r: ShapeNode, p: ShapePlacement) => {
        const b: ScreenRect =
            p.type === 'RECTANGLE'
                ? p.rect
                : p.type === 'POLYGON'
                  ? p.bounds
                  : {
                        x: p.point.x - ptSize / 2,
                        y: p.point.y - ptSize / 2,
                        width: ptSize,
                        height: ptSize,
                    };
        const st = r.e.style;
        st.left = `${b.x}px`;
        st.top = `${b.y}px`;
        st.width = `${b.width}px`;
        st.height = `${b.height}px`;
        if (r.p && p.type === 'POLYGON') {
            const pts = p.points.map((pt) => pt.join(',')).join(' ');
            if (r.p.getAttribute('points') !== pts)
                r.p.setAttribute('points', pts);
        }
    };
    const project = () => {
        const ls = prepared.peek();
        placements = ls.length ? placePreparedShapes(ls, toScreen) : [];
        eachDrawn(place);
    };

    effect(() => {
        const ls = prepared.get();
        const ed = edOpen.get();
        void vs.rendererReady;
        const keep = new Set<string>();
        for (const prep of ls) {
            const s = prep.common;
            const t = prep.geometry.type;
            const editable = ed && !s.isSearchHit;
            const tip = !s.isFullCanvasTarget && !!s.tooltip;
            keep.add(s.id);
            const prev = nodes.get(s.id);
            if (prev && prev.ed === editable && prev.t === t) {
                if (editable) {
                    if (prev.e.getAttribute('aria-label') !== s.tooltip)
                        prev.e.setAttribute('aria-label', s.tooltip);
                    if (tip) prev.e.setAttribute('data-tip', s.tooltip);
                    else prev.e.removeAttribute('data-tip');
                    prev.e.classList.toggle('tooltip', tip);
                    prev.e.classList.toggle('tooltip-primary', tip);
                }
                continue;
            }
            prev?.e.remove();
            let p: SVGPolygonElement | undefined;
            let f: HTMLElement | undefined;
            let child: Node | null = null;
            if (t === 'POLYGON') {
                p = svg(
                    'polygon',
                    cx(
                        'anno-polygon-shape',
                        editable && 'interactive',
                        s.isSearchHit && 'search-hit',
                    ),
                ) as unknown as SVGPolygonElement;
                child = svg(
                    'svg',
                    cx('anno-polygon-svg', !editable && 'readonly'),
                    p,
                );
            } else if (!editable) {
                child = f = h(
                    'div',
                    cx(
                        t === 'RECTANGLE'
                            ? 'anno-rect-fill'
                            : 'anno-point-fill',
                        s.isSearchHit && 'search-hit',
                    ),
                );
            }
            const idAttr = `annotation-visual-${s.id}`;
            const e = editable
                ? h(
                      'button',
                      {
                          type: 'button',
                          id: idAttr,
                          'data-annotation-id': s.annotationId,
                          class: cx(
                              EDIT_CLS[t],
                              tip && 'tooltip tooltip-primary',
                          ),
                          'data-tip': tip ? s.tooltip : undefined,
                          'aria-label': s.tooltip,
                          onclick: (ev: MouseEvent) =>
                              reqEdit(s.annotationId, ev),
                          onkeydown: (ev: KeyboardEvent) => {
                              if (ev.key === 'Enter' || ev.key === ' ') {
                                  ev.preventDefault();
                                  reqEdit(s.annotationId, ev);
                              }
                          },
                      },
                      child,
                  )
                : h(
                      'div',
                      {
                          id: idAttr,
                          'data-annotation-id': s.annotationId,
                          class: 'anno-readonly-wrap',
                      },
                      child,
                  );
            root.appendChild(e);
            nodes.set(s.id, { e, p, f, ed: editable, t });
        }
        for (const [id, r] of nodes)
            if (!keep.has(id)) {
                r.e.remove();
                nodes.delete(id);
            }
        project();
        syncVis();
    });

    effect(() => {
        void vs.hoveredAnnotationId;
        void vs.activeAnnotationId;
        void roTip.get();
        project();
        syncVis();
    });

    effect(() =>
        vs.subscribeSurfaceTap((pt) => {
            const hit = hitAt(pt.x, pt.y, (s) => !s.isFullCanvasTarget);
            vs.setActiveAnnotationId(hit ? hit.annotationId : null);
        }),
    );

    const hasShapes = computed(() => shown.get().length > 0);
    effect(() => (hasShapes.get() ? vs.subscribeFrame(project) : undefined));

    let rect: DOMRect | null = null;
    const onMove = (e: PointerEvent) => {
        if (
            !prepared.peek().length ||
            !(e.target instanceof Element && e.target.closest('.renderer-root'))
        ) {
            roTip.set(null);
            return;
        }
        if (!rect) {
            rect = root.getBoundingClientRect();
            requestAnimationFrame(() => {
                rect = null;
            });
        }
        const hov =
            !edOpen.peek() &&
            hitAt(
                e.clientX - rect.left,
                e.clientY - rect.top,
                (s) => !s.isSearchHit && !s.isFullCanvasTarget && !!s.tooltip,
            );
        roTip.set(
            hov
                ? {
                      id: hov.id,
                      t: hov.tooltip,
                      x: Math.min(
                          Math.max(e.clientX, 16),
                          window.innerWidth - 16,
                      ),
                      y: Math.min(
                          Math.max(e.clientY - 10, 16),
                          window.innerHeight - 16,
                      ),
                      s: tipSide(e.clientX, e.clientY),
                  }
                : null,
        );
    };
    const clearTip = () => roTip.set(null);

    effect(() =>
        untrack(() => {
            const stop = observePointDiameter(root, (d) => {
                ptSize = d;
                project();
            });
            const stage = root.parentElement;
            stage?.addEventListener('pointermove', onMove);
            stage?.addEventListener('pointerleave', clearTip);
            return () => {
                stop?.();
                stage?.removeEventListener('pointermove', onMove);
                stage?.removeEventListener('pointerleave', clearTip);
            };
        }),
    );

    const frag = document.createDocumentFragment();
    frag.append(
        root,
        show(
            () => roTip.get(),
            (tip) =>
                h('div', {
                    class: () =>
                        `tooltip tooltip-open tooltip-primary readonly-tooltip place-${tip().s}`,
                    'data-tip': () => tip().t,
                    'aria-hidden': 'true',
                    style: () =>
                        `position:fixed;left:${tip().x}px;top:${tip().y}px;width:0;height:0;`,
                }),
        ),
    );
    return frag;
}
