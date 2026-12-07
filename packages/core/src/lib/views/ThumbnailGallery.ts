import { cx, h, icon, list, show, svg } from '../dom.js';
import {
    afterFlush,
    computed,
    effect,
    getCtx,
    signal,
    untrack,
} from '../reactive.js';
import type { IconName } from '../generated/icons.js';
import { getMessages } from '../state/i18n.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { getCanvasLabel } from '../utils/canvasLabels.js';
import { getThumbnailSrc } from '../utils/getThumbnailSrc.js';
import { getCanvasChoices } from '../utils/iiifParsing.js';
import { isUnsupportedCanvasFor } from '../utils/paintingBodies.js';
import {
    GALLERY_EXPANDED_MOUNT_ALL,
    GALLERY_THUMB_VARS,
    getGalleryLayout,
    getGalleryScrollTarget,
    getGalleryThumbAspect,
    getGalleryThumbFrameHeight,
    getGalleryThumbItemHeight,
    getGalleryThumbItemWidth,
    getGalleryThumbSize,
    getGalleryWindow,
    type GalleryLayout,
} from '../components/galleryGeometry.js';
import {
    getCanvasId,
    getPagedCanvasGroups,
} from '../components/viewerControls.js';

type Edge = 'top' | 'bottom' | 'left' | 'right';
type Thumb = {
    id: string;
    l: string;
    s: string;
    i: number;
    c: boolean;
    u: boolean;
};
type Group = { id: string; i: number; t: Thumb[]; c: boolean };

const EDGES: Partial<Record<string, [Edge, IconName, IconName]>> = {
    top: ['bottom', 'CaretDown', 'CaretUp'],
    bottom: ['top', 'CaretUp', 'CaretDown'],
    left: ['right', 'CaretRight', 'CaretLeft'],
    right: ['left', 'CaretLeft', 'CaretRight'],
};
const AV_PLAY_PATH =
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-2 5.5 6.5 4.5-6.5 4.5v-9Z';

export function ThumbnailGallery(): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const m = getMessages();

    const canvases = () => vs.canvases as any[];
    const tMemo = new WeakMap<
        any,
        { i: number; c: string | undefined; l: string; cl: boolean; t: Thumb }
    >();
    const gMemo = new WeakMap<Thumb, Group>();

    const thumbFor = (cv: any, i: number): Thumb => {
        const id = getCanvasId(cv) || `canvas-${i}`;
        const c = vs.getSelectedChoice(id);
        const cl = vs.isCanvasClaimed(id);
        const l = vs.activeLocale;
        const mm = tMemo.get(cv);
        if (mm && mm.i === i && mm.c === c && mm.l === l && mm.cl === cl)
            return mm.t;
        const t: Thumb = {
            id,
            l: getCanvasLabel(cv, i, l),
            s: getThumbnailSrc(cv, 200, c),
            i,
            c: getCanvasChoices(cv).length > 0,
            u: isUnsupportedCanvasFor(vs, cv) && !cl,
        };
        tMemo.set(cv, { i, c, l, cl, t });
        return t;
    };

    const thumbs = computed(() => canvases().map(thumbFor));
    const paged = computed(() =>
        getPagedCanvasGroups(canvases(), vs.pagedOffset),
    );
    const pagedByC = computed(
        () =>
            new Map(
                paged
                    .get()
                    .flatMap((g) =>
                        g.entries.map((e) => [e.canvasId, g] as const),
                    ),
            ),
    );

    const ds = () => vs.dockSide as Edge;
    const exp = () => vs.galleryExpanded;
    const horiz = computed(
        () => !exp() && (ds() === 'top' || ds() === 'bottom'),
    );
    const constrain = () => ds() === 'left' || ds() === 'right';

    const spans = computed(() =>
        vs.viewingMode === 'paged'
            ? paged.get().map((g) => [g.startIndex, g.endIndex])
            : canvases().map((_, i) => [i, i]),
    );
    const groups = computed(() => {
        const ts = thumbs.get();
        return spans.get().map(([f, l]) => {
            const a = ts[f];
            const b = l > f ? ts[l] : null;
            const mm = gMemo.get(a);
            if (mm && mm.t[1] === (b ?? undefined)) return mm;
            const t = b ? [a, b] : [a];
            const g: Group = { id: a.id, i: a.i, t, c: t.some((x) => x.c) };
            gMemo.set(a, g);
            return g;
        });
    });
    const btnOfC = computed(() =>
        spans.get().flatMap(([f, l], b) => (l > f ? [b, b] : [b])),
    );
    const sizes = computed(() => {
        const ext = vs.galleryExtent;
        const cs = canvases();
        const cw = constrain();
        return spans
            .get()
            .map(([f, l]) =>
                getGalleryThumbSize(
                    ext,
                    cs.slice(f, l + 1).map(getGalleryThumbAspect),
                    cw,
                ),
            );
    });

    const vw = signal(0);
    const vh = signal(0);
    const tw = signal(0);
    const sl = signal(0);
    const st = signal(0);
    const fi = signal(-1);

    const layout = computed(() =>
        getGalleryLayout(sizes.get(), horiz.get(), horiz.get() ? 0 : tw.get()),
    );
    const mounted = computed(() => {
        const sz = sizes.get();
        const len = sz.length;
        const [ws, we] =
            exp() && len <= GALLERY_EXPANDED_MOUNT_ALL
                ? [0, len]
                : (() => {
                      const sp = Math.abs(horiz.get() ? sl.get() : st.get());
                      return getGalleryWindow(
                          layout.get(),
                          sp - 200,
                          sp + (horiz.get() ? vw.get() : vh.get()) + 200,
                      );
                  })();
        const f = fi.get();
        const out: number[] = [];
        const add = (from: number, to: number) => {
            for (
                let i = Math.max(from, (out.at(-1) ?? -1) + 1);
                i < Math.min(to, len);
                i++
            )
                out.push(i);
        };
        if (f >= 0 && f - 1 < ws) add(f - 1, f + 2);
        add(ws, we);
        if (f >= 0) add(f - 1, f + 2);
        return out;
    });

    effect(() => {
        if (!exp()) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                vs.setGalleryExpanded(false);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });

    return show(
        () => vs.showThumbnailGallery,
        () => {
            let contentEl: HTMLDivElement | null = null;
            let trackEl: HTMLDivElement | null = null;
            let laidOut: { s: number[][]; l: GalleryLayout } | null = null;

            const measure = () => {
                if (contentEl) {
                    vw.set(contentEl.clientWidth);
                    vh.set(contentEl.clientHeight);
                }
                if (trackEl) tw.set(trackEl.clientWidth);
            };
            effect(() => {
                measure();
                const ro = new ResizeObserver(measure);
                if (contentEl) ro.observe(contentEl);
                if (trackEl) ro.observe(trackEl);
                return () => ro.disconnect();
            });

            effect(() => {
                const next = { s: spans.get(), l: layout.get() };
                untrack(() => {
                    const prev = laidOut;
                    laidOut = next;
                    if (!exp() || !contentEl || prev?.s !== next.s) return;
                    const top = st.peek();
                    const idx = getGalleryWindow(prev.l, top, top)[0];
                    if (idx < next.l.y.length)
                        contentEl.scrollTop =
                            next.l.y[idx] + top - prev.l.y[idx];
                });
            });

            const hasTw = computed(() => tw.get() > 0);
            let queuedScroll: {
                sc: HTMLDivElement;
                hz: boolean;
                idx: number;
                center: boolean;
            } | null = null;
            effect(() => {
                if (!contentEl || !vs.canvasId || !canvases().length) return;
                const hz = horiz.get();
                if (!hz && !hasTw.get()) return;
                const idx = btnOfC.get()[vs.currentCanvasIndex];
                if (idx === undefined) return;
                const wasQueued = queuedScroll !== null;
                queuedScroll = { sc: contentEl, hz, idx, center: hz || exp() };
                if (wasQueued) return;
                // scrollTo forces layout; run it after the flush's other DOM writes so the frame lays out once.
                afterFlush(() => {
                    if (!queuedScroll) return;
                    const { sc, hz, idx, center } = queuedScroll;
                    queuedScroll = null;
                    const lay = layout.peek();
                    const sz = sizes.peek();
                    const target = getGalleryScrollTarget(
                        hz ? lay.x[idx] : lay.y[idx],
                        hz ? sz[idx].w : sz[idx].h,
                        hz ? vw.peek() : vh.peek(),
                        Math.abs(hz ? sl.peek() : st.peek()),
                        center,
                    );
                    sc.scrollTo?.(
                        hz
                            ? {
                                  left:
                                      getComputedStyle(sc).direction === 'rtl'
                                          ? -target
                                          : target,
                                  behavior: 'smooth',
                              }
                            : { top: target, behavior: 'smooth' },
                    );
                });
            });

            const tipLbl = () =>
                exp() ? m.collapse_gallery() : m.expand_gallery();
            return h(
                'div',
                {
                    class: () => {
                        const ex = exp();
                        const v = constrain();
                        return cx(
                            'gallery-root',
                            ex ? 'expanded' : 'docked',
                            !ex && (v ? 'dock-vertical' : 'dock-horizontal'),
                            EDGES[ds()] && `caret-${EDGES[ds()]![0]}`,
                            v && 'constrain-width',
                        );
                    },
                    style: () =>
                        `${GALLERY_THUMB_VARS};--ui-thumb-h:${getGalleryThumbFrameHeight(vs.galleryExtent)}px;--ui-thumb-item-w:${getGalleryThumbItemWidth(vs.galleryExtent)}px;`,
                },
                h(
                    'span',
                    {
                        class: () =>
                            `tooltip place-${exp() ? ds() : EDGES[ds()]?.[0]} toggle-anchor`,
                        'data-tip': tipLbl,
                    },
                    h(
                        'button',
                        {
                            class: 'expand-toggle toggle-edge',
                            onclick: () => vs.toggleGalleryExpanded(),
                            'aria-label': tipLbl,
                            'aria-expanded': () => String(exp()),
                        },
                        icon(() => EDGES[ds()]?.[exp() ? 2 : 1] as IconName, {
                            size: 12,
                        }),
                    ),
                ),
                h(
                    'div',
                    {
                        class: () =>
                            `gallery-content ${horiz.get() ? 'content-horizontal' : 'content-vertical'}`,
                        ref: (el: HTMLDivElement) => {
                            contentEl = el;
                        },
                        onscroll: () => {
                            if (contentEl) {
                                sl.set(contentEl.scrollLeft);
                                st.set(contentEl.scrollTop);
                            }
                        },
                    },
                    h(
                        'div',
                        {
                            class: () =>
                                `gallery-track ${horiz.get() ? 'track-horizontal' : 'track-vertical'}`,
                            style: () =>
                                `${horiz.get() ? 'width' : 'height'}: ${layout.get().extent}px`,
                            ref: (el: HTMLDivElement) => {
                                trackEl = el;
                            },
                            onfocusout: (e: FocusEvent) => {
                                if (
                                    !contentEl?.contains(
                                        e.relatedTarget as Node,
                                    )
                                )
                                    fi.set(-1);
                            },
                        },
                        list(
                            () => mounted.get(),
                            (i) => groups.get()[i]?.id ?? i,
                            (getI) => {
                                const getG = () => groups.get()[getI()];
                                return h(
                                    'button',
                                    {
                                        class: () =>
                                            cx(
                                                'thumb-item',
                                                getG()?.t.some(
                                                    (t) => t.id === vs.canvasId,
                                                ) && 'selected',
                                            ),
                                        style: () => {
                                            const i = getI();
                                            const lay = layout.get();
                                            return `inset-inline-start:${lay.x[i]}px;${horiz.get() ? `height:${getGalleryThumbItemHeight(vs.galleryExtent)}px` : `top:${lay.y[i]}px`}`;
                                        },
                                        'data-id': () => getG()?.id,
                                        'aria-label': () =>
                                            `Select canvas ${getG()
                                                ?.t.map((t) => t.l)
                                                .join(' / ')}`,
                                        onclick: () => {
                                            const id = getG().id;
                                            const target =
                                                vs.viewingMode === 'paged'
                                                    ? pagedByC.get().get(id)
                                                          ?.entries[0]?.canvasId
                                                    : id;
                                            if (target) vs.setCanvas(target);
                                            if (vs.galleryExpanded)
                                                vs.setGalleryExpanded(false);
                                        },
                                        onfocus: () => fi.set(getI()),
                                    },
                                    h(
                                        'div',
                                        {
                                            class: () =>
                                                cx(
                                                    'thumb-frame',
                                                    vs.viewingDirection ===
                                                        'right-to-left' &&
                                                        'frame-rtl',
                                                    (getG()?.t.length ?? 0) >
                                                        1 && 'frame-paged',
                                                ),
                                        },
                                        list(
                                            () => getG()?.t ?? [],
                                            (t) => t.id,
                                            (getT) =>
                                                h(
                                                    'div',
                                                    {
                                                        class: 'thumb-pane',
                                                        style: () =>
                                                            `--ui-thumb-aspect:${getGalleryThumbAspect(canvases()[getT().i])}`,
                                                    },
                                                    show(
                                                        () => getT().s,
                                                        (src) =>
                                                            h('img', {
                                                                src,
                                                                alt: () =>
                                                                    getT().l,
                                                                class: 'thumb-img',
                                                                loading: 'lazy',
                                                                draggable:
                                                                    'false',
                                                            }),
                                                        () =>
                                                            h(
                                                                'span',
                                                                'thumb-placeholder',
                                                                show(
                                                                    () =>
                                                                        getT()
                                                                            .u,
                                                                    () =>
                                                                        svg(
                                                                            'svg',
                                                                            {
                                                                                class: 'thumb-av-glyph',
                                                                                'data-testid':
                                                                                    'thumb-av-glyph',
                                                                                viewBox:
                                                                                    '0 0 24 24',
                                                                                fill: 'currentColor',
                                                                                'aria-hidden':
                                                                                    'true',
                                                                                focusable:
                                                                                    'false',
                                                                            },
                                                                            svg(
                                                                                'path',
                                                                                {
                                                                                    d: AV_PLAY_PATH,
                                                                                },
                                                                            ),
                                                                        ),
                                                                    () => '?',
                                                                ),
                                                            ),
                                                    ),
                                                ),
                                        ),
                                    ),
                                    h(
                                        'div',
                                        {
                                            class: 'thumb-label',
                                            title: () => {
                                                const g = getG();
                                                return g?.t
                                                    .map(
                                                        (t, p) =>
                                                            `${g.i + 1 + p}. ${t.l}`,
                                                    )
                                                    .join(' / ');
                                            },
                                        },
                                        h(
                                            'div',
                                            {
                                                class: () =>
                                                    cx(
                                                        'label-stack',
                                                        (getG()?.t.length ??
                                                            0) > 1 &&
                                                            'label-overlay',
                                                    ),
                                            },
                                            list(
                                                () => getG()?.t ?? [],
                                                (t) => t.id,
                                                (getT, getP) =>
                                                    h(
                                                        'div',
                                                        'label-line',
                                                        h(
                                                            'span',
                                                            'label-num',
                                                            () =>
                                                                `${getG().i + 1 + getP()}.`,
                                                        ),
                                                        () => getT().l,
                                                        show(
                                                            () => {
                                                                const g =
                                                                    getG();
                                                                return (
                                                                    g.c &&
                                                                    (getP() ===
                                                                        1 ||
                                                                        g.t
                                                                            .length ===
                                                                            1)
                                                                );
                                                            },
                                                            () =>
                                                                h(
                                                                    'span',
                                                                    {
                                                                        class: 'choice-badge',
                                                                        title: 'Has choices/layers',
                                                                    },
                                                                    icon(
                                                                        'Stack',
                                                                        {
                                                                            size: 12,
                                                                            class: 'choice-icon',
                                                                        },
                                                                    ),
                                                                ),
                                                        ),
                                                    ),
                                            ),
                                        ),
                                    ),
                                );
                            },
                        ),
                    ),
                ),
            );
        },
    );
}
