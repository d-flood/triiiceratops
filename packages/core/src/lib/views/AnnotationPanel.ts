import {
    cx,
    h,
    icon,
    list,
    sanitizedHtml,
    show,
    svg,
    uiBadge,
    uiButton,
} from '../dom.js';
import { computed, effect, getCtx, untrack } from '../reactive.js';
import { getMessages } from '../state/i18n.js';
import { useReducedMotion } from '../state/reducedMotion.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import {
    extractBody,
    type AnnotationBody,
} from '../utils/annotationAdapter.js';
import { collectCanvasAnnotations } from '../utils/canvasAnnotations.js';
import { getAnnotationId } from '../utils/iiifIds.js';
import { isSafeUrl } from '../utils/sanitizeHtml.js';

const LINK_PATH =
    'M136.37,187.53a12,12,0,0,1,0,17l-5.94,5.94a60,60,0,0,1-84.88-84.88l24.12-24.12A60,60,0,0,1,152.06,99,12,12,0,1,1,135,116a36,36,0,0,0-50.93,1.57L60,141.66a36,36,0,0,0,50.93,50.93l5.94-5.94A12,12,0,0,1,136.37,187.53Zm81.51-149.41a60,60,0,0,0-84.88,0l-5.94,5.94a12,12,0,0,0,17,17l5.94-5.94a36,36,0,0,1,50.93,50.93l-24.11,24.12A36,36,0,0,1,121,140a12,12,0,1,0-17.08,17,60,60,0,0,0,82.39,2.46l24.12-24.12A60,60,0,0,0,217.88,38.12Z';

const bodyLink = (href: string, text: string) =>
    h(
        'a',
        {
            href,
            target: '_blank',
            rel: 'noopener noreferrer',
            class: 'link',
            onclick: (e: MouseEvent) => e.stopPropagation(),
        },
        svg(
            'svg',
            {
                xmlns: 'http://www.w3.org/2000/svg',
                width: 12,
                height: 12,
                fill: 'currentColor',
                viewBox: '0 0 256 256',
            },
            svg('path', { d: LINK_PATH }),
        ),
        h('span', 'link-text', text),
    );

export function AnnotationPanel(): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const m = getMessages();
    const rm = useReducedMotion();

    type Row = { id: string; b: AnnotationBody[]; s: boolean; l: string };
    let prevRows = new Map<string, Row>();
    const rendered = computed(() => {
        const next = new Map<string, Row>();
        const rows = collectCanvasAnnotations({
            manifestId: vs.manifestId,
            canvasIds: vs.annotatableCanvasIds,
            getAnnotations: (mid, cid) => vs.getAnnotations(mid, cid),
            searchAnnotations: vs.showSearchPanel ? vs.searchAnnotations : [],
        })
            .flatMap((e) => e.annotations)
            .map((a: any): Row => {
                const row = {
                    id: getAnnotationId(a),
                    b: extractBody(a, vs.activeLocale),
                    s: !!a.isSearchHit,
                    l: a.label || '',
                };
                const old = prevRows.get(row.id);
                // Reusing the old object stops the keyed list rebuilding the row's DOM.
                const keep =
                    old &&
                    old.s === row.s &&
                    old.l === row.l &&
                    JSON.stringify(old.b) === JSON.stringify(row.b);
                if (row.id) next.set(row.id, keep ? old : row);
                return keep ? old : row;
            });
        prevRows = next;
        return rows;
    });
    const toggleable = computed(() => rendered.get().filter((a) => !a.s));
    const allVis = computed(() => {
        const ls = toggleable.get();
        return (
            ls.length > 0 &&
            ls.every((a) => !a.id || vs.visibleAnnotationIds.has(a.id))
        );
    });

    return show(
        () => vs.showAnnotations,
        () => {
            let listEl: HTMLElement | null = null;
            effect(() => {
                const aid = vs.activeAnnotationId;
                const row =
                    aid &&
                    listEl?.querySelector(
                        `[data-annotation-row="${CSS.escape(aid)}"]`,
                    );
                if (row instanceof HTMLElement) {
                    row.scrollIntoView?.({
                        block: 'nearest',
                        behavior: untrack(() => rm.current) ? 'auto' : 'smooth',
                    });
                }
            });

            return h(
                'div',
                {
                    'data-panel-id': 'annotations',
                    class: 'tri-panel ap',
                    role: 'dialog',
                    'aria-label': () => m.settings_submenu_annotations(),
                },
                h(
                    'div',
                    'toolbar tri-panel-bar',
                    h('div', 'count', () =>
                        m.annotations_count({ count: rendered.get().length }),
                    ),
                    uiButton(
                        {
                            size: 'sm',
                            ghost: true,
                            class: 'toggle-all-btn',
                            disabled: () => !toggleable.get().length,
                            onclick: () =>
                                vs.setAllAnnotationsVisible(!allVis.get()),
                        },
                        icon(() => (allVis.get() ? 'Eye' : 'EyeSlash'), {
                            size: 16,
                        }),
                        () =>
                            allVis.get()
                                ? m.hide_all_annotations()
                                : m.show_all_annotations(),
                    ),
                ),
                h(
                    'div',
                    {
                        class: 'list',
                        ref: (el: HTMLElement) => {
                            listEl = el;
                        },
                    },
                    show(
                        () => rendered.get().length > 0,
                        () =>
                            list(
                                () => rendered.get(),
                                (a, i) => a.id || `#${i}`,
                                (ga, gi) => {
                                    const vis = () => {
                                        const a = ga();
                                        return (
                                            a.s ||
                                            vs.visibleAnnotationIds.has(a.id)
                                        );
                                    };
                                    const act = () =>
                                        vs.activeAnnotationId === ga().id;
                                    const bodyId = () =>
                                        `annotation-list-body-${ga().id}`;
                                    const pick = () => {
                                        const id = ga().id;
                                        if (id) vs.setActiveAnnotationId(id);
                                    };
                                    return h(
                                        'div',
                                        {
                                            class: () =>
                                                cx(
                                                    'row tri-panel-row',
                                                    !vis() && 'dimmed',
                                                    act() && 'active',
                                                ),
                                            'aria-current': () =>
                                                act() ? 'true' : undefined,
                                            'data-annotation-row': () =>
                                                ga().id,
                                            id: () =>
                                                `annotation-list-item-${ga().id}`,
                                            onmouseenter: () =>
                                                vs.setHoveredAnnotationId(
                                                    ga().id,
                                                ),
                                            onmouseleave: () =>
                                                vs.setHoveredAnnotationId(null),
                                            onclick: (e: MouseEvent) => {
                                                if (
                                                    e.target instanceof
                                                        Element &&
                                                    e.target.closest(
                                                        'a,button,input,select,textarea,summary,[role="button"],[data-annotation-interactive="true"]',
                                                    )
                                                )
                                                    return;
                                                e.preventDefault();
                                                pick();
                                            },
                                        },
                                        uiButton(
                                            {
                                                size: 'xs',
                                                circle: true,
                                                ghost: true,
                                                class: 'eye-btn',
                                                'aria-label': () =>
                                                    vis()
                                                        ? m.hide_annotation()
                                                        : m.show_annotation(),
                                                disabled: () => ga().s,
                                                onclick: (e: MouseEvent) => {
                                                    e.stopPropagation();
                                                    const a = ga();
                                                    if (!a.s && a.id)
                                                        vs.setAnnotationVisible(
                                                            a.id,
                                                            !vis(),
                                                        );
                                                },
                                            },
                                            icon(
                                                () =>
                                                    vis() ? 'Eye' : 'EyeSlash',
                                                { size: 16 },
                                            ),
                                        ),
                                        h(
                                            'div',
                                            'content',
                                            h(
                                                'button',
                                                {
                                                    type: 'button',
                                                    class: 'content-head',
                                                    'aria-pressed': () =>
                                                        String(act()),
                                                    'aria-describedby': bodyId,
                                                    onclick: pick,
                                                },
                                                h(
                                                    'span',
                                                    'index',
                                                    () => `#${gi() + 1}`,
                                                ),
                                                show(
                                                    () => {
                                                        const a = ga();
                                                        return (
                                                            a.l &&
                                                            !a.b.some(
                                                                (x) =>
                                                                    x.value ===
                                                                    a.l,
                                                            )
                                                        );
                                                    },
                                                    () =>
                                                        h(
                                                            'span',
                                                            'label',
                                                            () => ga().l,
                                                        ),
                                                ),
                                            ),
                                            h(
                                                'div',
                                                {
                                                    class: 'viewer-html bodies',
                                                    id: bodyId,
                                                },
                                                () => {
                                                    const bs = ga().b;
                                                    if (!bs.length)
                                                        return h(
                                                            'span',
                                                            'no-content',
                                                            () =>
                                                                m.no_content(),
                                                        );
                                                    return bs.map((b) =>
                                                        h(
                                                            'div',
                                                            'body-row',
                                                            b.href
                                                                ? bodyLink(
                                                                      b.href,
                                                                      b.value ||
                                                                          b.href,
                                                                  )
                                                                : b.purpose ===
                                                                    'tagging'
                                                                  ? uiBadge(
                                                                        {
                                                                            variant:
                                                                                'primary',
                                                                            outline: true,
                                                                            size: 'sm',
                                                                        },
                                                                        b.value,
                                                                    )
                                                                  : b.purpose ===
                                                                      'linking'
                                                                    ? isSafeUrl(
                                                                          b.value,
                                                                      )
                                                                        ? bodyLink(
                                                                              b.value,
                                                                              b.value,
                                                                          )
                                                                        : h(
                                                                              'span',
                                                                              'link-text',
                                                                              b.value,
                                                                          )
                                                                    : b.isHtml
                                                                      ? sanitizedHtml(
                                                                            {
                                                                                html: b.value,
                                                                            },
                                                                        )
                                                                      : b.value ||
                                                                        '(No content)',
                                                        ),
                                                    );
                                                },
                                            ),
                                        ),
                                    );
                                },
                            ),
                        () =>
                            h('div', 'tri-panel-empty', () =>
                                m.no_annotations_available(),
                            ),
                    ),
                ),
            );
        },
    );
}
