import {
    cx,
    h,
    icon,
    list,
    show,
    uiBadge,
    uiButton,
    uiSpinner,
    uiTextInput,
} from '../dom.js';
import {
    afterFlush,
    computed,
    effect,
    getCtx,
    signal,
    TrackedSet,
} from '../reactive.js';
import { getMessages } from '../state/i18n.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { segmentHighlights } from '../utils/highlightSegments.js';
import { getCanvasId } from '../components/viewerControls.js';

const excerpt = (text: string, cls: string | null = null) =>
    h(
        'span',
        cls,
        segmentHighlights(text).map((s) =>
            s.highlighted
                ? h('mark', null, s.text)
                : document.createTextNode(s.text),
        ),
    );

export function SearchPanel(): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const m = getMessages();
    const draft = signal(vs.searchQuery);
    effect(() => draft.set(vs.searchQuery));

    const expanded = new TrackedSet<number>();
    const total = computed(() =>
        vs.searchResults.reduce((s, g) => s + g.hits.length, 0),
    );
    const run = () => {
        void vs.search(draft.peek());
    };
    const go = (ci: number) => {
        const id = getCanvasId(vs.canvases[ci]);
        if (id) vs.setCanvas(id);
    };

    return show(
        () => vs.showSearchPanel,
        () => {
            let resultsEl: HTMLElement | null = null;
            effect(() => {
                if (
                    !resultsEl ||
                    !vs.searchResults.length ||
                    vs.currentCanvasIndex < 0
                )
                    return;
                const idx = vs.currentCanvasIndex;
                // The results list may re-mount later in this same flush.
                afterFlush(() =>
                    resultsEl
                        ?.querySelector(`[data-canvas-index="${idx}"]`)
                        ?.scrollIntoView?.({
                            behavior: 'smooth',
                            block: 'nearest',
                        }),
                );
            });

            return h(
                'div',
                {
                    'data-panel-id': 'search',
                    class: 'tri-panel sp',
                    role: 'dialog',
                    'aria-label': () => m.search_panel_title(),
                },
                h(
                    'div',
                    'search-bar',
                    h(
                        'div',
                        'search-input-wrap',
                        uiTextInput({
                            value: () => draft.get(),
                            onInput: (v) => draft.set(v),
                            onkeydown: (e) => {
                                if (e.key === 'Enter') run();
                            },
                            placeholder: () => m.search_panel_placeholder(),
                            class: 'search-input',
                        }),
                        uiButton(
                            {
                                variant: 'primary',
                                class: 'search-button',
                                onclick: run,
                                'aria-label': () => m.search_panel_title(),
                            },
                            show(
                                () => vs.isSearching,
                                () => uiSpinner({ size: 'xs' }),
                                () =>
                                    icon('MagnifyingGlass', {
                                        size: 20,
                                        weight: 'bold',
                                    }),
                            ),
                        ),
                    ),
                ),
                h(
                    'div',
                    {
                        class: 'results',
                        ref: (el: HTMLElement) => {
                            resultsEl = el;
                        },
                    },
                    show(
                        () => vs.isSearching,
                        () =>
                            h(
                                'div',
                                'loading-wrap',
                                uiSpinner({
                                    size: 'lg',
                                    class: 'loading-primary',
                                }),
                            ),
                        () =>
                            show(
                                () => !vs.searchResults.length,
                                () =>
                                    h(
                                        'div',
                                        {
                                            class: () =>
                                                cx(
                                                    'empty',
                                                    !vs.searchQuery &&
                                                        'empty-instruction',
                                                ),
                                        },
                                        () =>
                                            vs.searchQuery
                                                ? m.search_panel_no_results({
                                                      query: vs.searchQuery,
                                                  })
                                                : m.search_panel_instruction(),
                                    ),
                                () => [
                                    h('div', 'results-count', () =>
                                        m.search_panel_results_count({
                                            count: total.get(),
                                        }),
                                    ),
                                    list(
                                        () => vs.searchResults,
                                        (g) => g.canvasIndex,
                                        (gg) =>
                                            h(
                                                'div',
                                                {
                                                    'data-canvas-index': () =>
                                                        gg().canvasIndex,
                                                    class: () =>
                                                        cx(
                                                            'group',
                                                            vs.currentCanvasIndex ===
                                                                gg()
                                                                    .canvasIndex &&
                                                                'current',
                                                        ),
                                                    role: 'button',
                                                    tabIndex: 0,
                                                    onclick: () =>
                                                        go(gg().canvasIndex),
                                                    onkeydown: (
                                                        e: KeyboardEvent,
                                                    ) => {
                                                        if (
                                                            e.key === 'Enter' ||
                                                            e.key === ' '
                                                        ) {
                                                            e.preventDefault();
                                                            go(
                                                                gg()
                                                                    .canvasIndex,
                                                            );
                                                        }
                                                    },
                                                },
                                                h(
                                                    'div',
                                                    'group-header',
                                                    h(
                                                        'span',
                                                        null,
                                                        () => gg().canvasLabel,
                                                    ),
                                                    uiBadge(
                                                        {
                                                            size: 'sm',
                                                            style: '--badge-color:var(--panel-surface);',
                                                        },
                                                        () => {
                                                            const n =
                                                                gg().hits
                                                                    .length;
                                                            return `${n} ${n === 1 ? 'result' : 'results'}`;
                                                        },
                                                    ),
                                                ),
                                                h(
                                                    'div',
                                                    'excerpts',
                                                    () => {
                                                        const g = gg();
                                                        return (
                                                            expanded.has(
                                                                g.canvasIndex,
                                                            )
                                                                ? g.hits
                                                                : g.hits.slice(
                                                                      0,
                                                                      2,
                                                                  )
                                                        ).map((hit, i) => [
                                                            i > 0 &&
                                                                h(
                                                                    'span',
                                                                    'separator',
                                                                    '|',
                                                                ),
                                                            hit.type === 'hit'
                                                                ? [
                                                                      excerpt(
                                                                          hit.before ??
                                                                              '',
                                                                      ),
                                                                      excerpt(
                                                                          hit.match,
                                                                          'match',
                                                                      ),
                                                                      excerpt(
                                                                          hit.after ??
                                                                              '',
                                                                      ),
                                                                  ]
                                                                : excerpt(
                                                                      hit.match,
                                                                  ),
                                                        ]);
                                                    },
                                                    show(
                                                        () =>
                                                            gg().hits.length >
                                                            2,
                                                        () =>
                                                            uiButton(
                                                                {
                                                                    ghost: true,
                                                                    size: 'xs',
                                                                    class: 'show-more',
                                                                    onclick: (
                                                                        e: MouseEvent,
                                                                    ) => {
                                                                        e.stopPropagation();
                                                                        const k =
                                                                            gg()
                                                                                .canvasIndex;
                                                                        if (
                                                                            !expanded.delete(
                                                                                k,
                                                                            )
                                                                        )
                                                                            expanded.add(
                                                                                k,
                                                                            );
                                                                    },
                                                                },
                                                                () =>
                                                                    expanded.has(
                                                                        gg()
                                                                            .canvasIndex,
                                                                    )
                                                                        ? 'Show less'
                                                                        : `+${gg().hits.length - 2} more`,
                                                            ),
                                                    ),
                                                ),
                                            ),
                                    ),
                                ],
                            ),
                    ),
                ),
            );
        },
    );
}
