import { attachAction, cx, h, icon, list, show, uiButton } from '../dom.js';
import {
    computed,
    effect,
    getCtx,
    signal,
    syncEffect,
    untrack,
} from '../reactive.js';
import { getMessages } from '../state/i18n.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { getCanvasLabel } from '../utils/canvasLabels.js';
import { dismissible } from '../utils/dismissible.js';
import { getCanvasId } from '../utils/iiifIds.js';
import { nextRovingIndex } from '../utils/roving.js';
import { scrollWithin } from '../utils/scrollWithin.js';
import {
    getCanvasNavLayout,
    getPagedCanvasGroups,
} from '../components/viewerControls.js';

export function CanvasMenu(opts: {
    openDown: () => boolean;
    tooltipPlacement: () => string;
}): HTMLElement {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const m = getMessages();
    const trigger = signal<HTMLButtonElement | null>(null);
    let listEl: HTMLDivElement | null = null;

    const open = () => vs.openMenu === 'canvases';
    const pos = () => `${vs.currentCanvasIndex + 1} / ${vs.canvases.length}`;
    const paged = computed(() =>
        vs.viewingMode === 'paged'
            ? getPagedCanvasGroups(vs.canvases, vs.pagedOffset)
            : null,
    );
    const groupOf = (i: number) =>
        paged.get()?.find((g) => i >= g.startIndex && i <= g.endIndex);
    const cur = computed(() => {
        const i = vs.currentCanvasIndex;
        const g = groupOf(i);
        return g ? [g.startIndex, g.endIndex] : [i, i];
    });
    const ends = computed(() => {
        const last = vs.canvases.length - 1;
        const [s, e] = cur.get();
        const both = [
            { i: 0, l: m.first_canvas(), d: s === 0 },
            { i: last, l: m.last_canvas(), d: e === last },
        ];
        return getCanvasNavLayout(vs.viewingDirection).leftButton === 'previous'
            ? both
            : both.reverse();
    });

    const goTo = (i: number) => {
        const cid = paged.get()
            ? groupOf(i)?.entries[0]?.canvasId
            : getCanvasId(vs.canvases[i]);
        if (cid && cid !== vs.canvasId) vs.setCanvas(cid);
        vs.setOpenMenu(null);
        trigger.peek()?.focus();
    };

    const endsRow = () =>
        h(
            'div',
            { class: 'ends', role: 'group' },
            h(
                'button',
                {
                    type: 'button',
                    role: 'menuitem',
                    class: 'tri-menu-item',
                    disabled: () => ends.get()[0].d,
                    onclick: () => goTo(ends.get()[0].i),
                },
                icon('CaretLineLeft', { size: 16 }),
                h('span', null, () => ends.get()[0].l),
            ),
            h(
                'button',
                {
                    type: 'button',
                    role: 'menuitem',
                    class: 'tri-menu-item trailing',
                    disabled: () => ends.get()[1].d,
                    onclick: () => goTo(ends.get()[1].i),
                },
                h('span', null, () => ends.get()[1].l),
                icon('CaretLineRight', { size: 16 }),
            ),
        );

    return h(
        'div',
        'canvas-menu',
        uiButton(
            {
                size: 'sm',
                ghost: true,
                class: () =>
                    cx(
                        'nav-index',
                        !open() && `tooltip ${opts.tooltipPlacement()}`,
                    ),
                'data-tip': m.go_to_canvas,
                'aria-label': () => `${m.go_to_canvas()} (${pos()})`,
                'aria-haspopup': 'menu',
                'aria-expanded': () => String(open()),
                'aria-controls': 'tri-flyout-canvases',
                onclick: () => {
                    vs.toggleMenu('canvases');
                    requestAnimationFrame(() =>
                        listEl
                            ?.querySelector<HTMLElement>(
                                '[aria-current="true"]',
                            )
                            ?.focus({ preventScroll: true }),
                    );
                },
                ref: (el: HTMLButtonElement) => trigger.set(el),
            },
            pos,
        ),
        show(open, () => {
            const down = opts.openDown;
            const menu = h(
                'div',
                {
                    id: 'tri-flyout-canvases',
                    class: () =>
                        cx(
                            'tri-menu tri-menu-surface wide canvas-list',
                            down() && 'down',
                        ),
                    ref: (el: HTMLElement) =>
                        syncEffect(() =>
                            el.style.setProperty(
                                '--digits',
                                String(String(vs.canvases.length).length),
                            ),
                        ),
                    role: 'menu',
                    tabIndex: -1,
                    'aria-label': m.go_to_canvas,
                    onkeydown: (e: KeyboardEvent) => {
                        const ct = e.currentTarget as HTMLElement;
                        const items = Array.from(
                            ct.querySelectorAll<HTMLElement>(
                                '[role="menuitem"]:not(:disabled)',
                            ),
                        );
                        const root = ct.getRootNode() as Document | ShadowRoot;
                        const next =
                            items[
                                nextRovingIndex(
                                    e.key,
                                    items.indexOf(
                                        root.activeElement as HTMLElement,
                                    ),
                                    items.length,
                                )
                            ];
                        if (!next) return;
                        e.preventDefault();
                        next.focus({ preventScroll: true });
                        if (listEl?.contains(next))
                            scrollWithin(listEl, next, 'nearest');
                    },
                },
                show(down, endsRow),
                h(
                    'div',
                    {
                        class: 'rows',
                        ref: (el: HTMLDivElement) => {
                            listEl = el;
                        },
                    },
                    list(
                        () => vs.canvases,
                        (_c, i) => i,
                        (gc, gi) => {
                            const isCur = () => {
                                const i = gi();
                                const [s, e] = cur.get();
                                return i >= s && i <= e;
                            };
                            return h(
                                'button',
                                {
                                    type: 'button',
                                    role: 'menuitem',
                                    class: () =>
                                        cx(
                                            'tri-menu-item row',
                                            isCur() && 'is-active',
                                        ),
                                    'aria-current': () =>
                                        isCur() ? 'true' : undefined,
                                    tabIndex: -1,
                                    onclick: () => goTo(gi()),
                                },
                                h('span', 'ordinal', () => `${gi() + 1}.`),
                                ' ',
                                h('span', 'label', () =>
                                    getCanvasLabel(gc(), gi(), vs.activeLocale),
                                ),
                                show(isCur, () => icon('Check', { size: 16 })),
                            );
                        },
                    ),
                ),
                show(() => !down(), endsRow),
            );
            attachAction(menu, dismissible, () => ({
                onDismiss: () => vs.setOpenMenu(null),
                invoker: trigger.get(),
                within: [trigger.get()],
                focusOnMount: false,
            }));
            effect(() =>
                untrack(() => {
                    const area = menu
                        .closest('.viewer-area')
                        ?.getBoundingClientRect();
                    const bar = menu.parentElement?.getBoundingClientRect();
                    if (area && bar) {
                        menu.style.setProperty(
                            '--room',
                            `${down() ? area.bottom - bar.bottom : bar.top - area.top}px`,
                        );
                    }
                    const rows = menu.querySelector<HTMLElement>('.rows');
                    const row = rows?.querySelector('[aria-current="true"]');
                    if (rows && row) scrollWithin(rows, row, 'center');
                }),
            );
            return menu;
        }),
    );
}
