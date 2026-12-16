import { cx, h, icon, list, show, uiButton, uiNativeSelect } from '../dom.js';
import { computed, effect, getCtx, signal, untrack } from '../reactive.js';
import type { IconName } from '../generated/icons.js';
import { getMessages } from '../state/i18n.js';
import { manifestsState } from '../state/manifests.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { ZERO_VIEWPORT_INSET, type ViewportInset } from '../types/viewport.js';
import { getResourceId } from '../utils/iiifIds.js';
import { resolveLanguageValue } from '../utils/languageMap.js';
import {
    hasDescriptiveDetail,
    normalizeDescriptiveMetadata,
} from '../utils/metadataNormalization.js';
import { thumbnailNavKeyframes } from '../utils/structures.js';
import {
    canIdleHide,
    getCanvasNavLayout,
    getVisibleChoiceGroups,
    IDLE_CHROME_DELAY_MS,
    SAME_ROW_EPSILON_PX,
    shouldShowGroupDivider,
    shouldUseAbbreviatedChoiceLabels,
    type ChoiceGroup,
} from '../components/viewerControls.js';
import { CanvasInfoPopover } from './CanvasInfoPopover.js';
import { CanvasMenu } from './CanvasMenu.js';
import { Toolbar } from './Toolbar.js';
import { Transport } from './Transport.js';

const clampEdge = (v: number) =>
    Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
const divV = () => h('div', 'divider-v');

export function ViewerControls(): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const m = getMessages();

    const isUnified = () => vs.config.controls === 'unified';
    const showNav = () => vs.showCanvasNav && vs.canvases.length > 1;
    const showZoom = () => vs.showZoomControls;

    const groups = computed((): ChoiceGroup[] => {
        const mid = vs.manifestId;
        const cid = vs.canvasId;
        return mid && cid
            ? getVisibleChoiceGroups({
                  canvases: manifestsState.getCanvases(mid),
                  currentCanvasId: cid,
                  currentCanvasIndex: vs.currentCanvasIndex,
                  viewingMode: vs.viewingMode,
                  pagedOffset: vs.pagedOffset,
                  viewingDirection: vs.viewingDirection,
                  getSelectedChoice: (id) => vs.getSelectedChoice(id),
              })
            : [];
    });

    const leftG = computed(() => groups.get().find((g) => g.side === 'left'));
    const rightG = computed(() => groups.get().find((g) => g.side === 'right'));
    const showInfo = computed(
        () =>
            vs.config.information?.showButton !== false &&
            hasDescriptiveDetail(
                normalizeDescriptiveMetadata(
                    vs.canvases[vs.currentCanvasIndex],
                    vs.activeLocale,
                ),
            ),
    );
    const hasCenter = () => showZoom() || showNav() || showInfo.get();
    const abbr = computed(() =>
        shouldUseAbbreviatedChoiceLabels(vs.viewingMode, groups.get()),
    );
    const navLayout = computed(() => getCanvasNavLayout(vs.viewingDirection));
    const chrome = computed(() =>
        vs.transportChromeRevision >= 0 ? vs.transportChrome[0] : null,
    );
    const keyframes = computed(() =>
        chrome.get() ? thumbnailNavKeyframes(vs.structures, vs.canvasId) : [],
    );
    const dockedTop = () => vs.config.nav?.edge === 'top';
    const tipPlace = () => (dockedTop() ? 'place-bottom' : 'place-top');

    const barEl = signal<HTMLDivElement | null>(null);
    const tbEl = signal<HTMLDivElement | null>(null);
    const trEl = signal<HTMLDivElement | null>(null);
    const navEl = signal<HTMLDivElement | null>(null);
    const tbC = signal<number | null>(null);
    const trC = signal<number | null>(null);
    const navC = signal<number | null>(null);
    const idleHidden = signal(false);

    const barWrapped = computed(() => {
        const cs = [tbC.get(), trC.get(), navC.get()].filter(
            (c): c is number => c !== null,
        );
        return (
            cs.length > 1 &&
            Math.max(...cs) - Math.min(...cs) > SAME_ROW_EPSILON_PX
        );
    });

    let zoomAt: number | null = null;
    let zoomHeld = false;
    const releaseZoom = () => {
        if (zoomAt === null) return;
        zoomHeld = performance.now() - zoomAt >= 200;
        zoomAt = null;
        vs.holdZoom(0);
    };

    const choiceLbl = (c: any, i: number) =>
        (c.label && resolveLanguageValue(c.label, vs.activeLocale)) ||
        `Option ${i + 1}`;
    const pickChoice = (cid: string, item: any) => {
        const id = cid && getResourceId(item);
        if (id) vs.selectChoice(cid, id);
    };

    const publishInset = (next: ViewportInset) => {
        const cur = untrack(() => vs.chromeInset);
        if (
            cur.top !== next.top ||
            cur.right !== next.right ||
            cur.bottom !== next.bottom ||
            cur.left !== next.left
        ) {
            vs.chromeInset = next;
        }
    };

    effect(() => {
        const bar = barEl.get();
        const gs = [tbEl.get(), trEl.get(), navEl.get()];
        if (!bar) return;
        const mid = (el: HTMLElement | null) =>
            el && el.offsetWidth > 0
                ? el.offsetTop + el.offsetHeight / 2
                : null;
        const update = () => {
            tbC.set(mid(gs[0]));
            trC.set(mid(gs[1]));
            navC.set(mid(gs[2]));
        };
        const ro = new ResizeObserver(update);
        ro.observe(bar);
        for (const g of gs) if (g) ro.observe(g);
        update();
        return () => ro.disconnect();
    });

    effect(() => {
        const ch = chrome.get();
        const bar = barEl.get();
        const viewer = bar?.parentElement;
        if (!ch || !bar || !viewer) return;
        let inBar = false;
        let playing = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let dead = false;

        const cancel = () => {
            clearTimeout(timer);
            timer = undefined;
        };
        const schedule = () => {
            cancel();
            if (!playing) return;
            timer = setTimeout(() => {
                timer = undefined;
                if (
                    canIdleHide({
                        playing,
                        pointerInBar: inBar,
                        keyboardFocusInBar:
                            !!bar.querySelector(':focus-visible'),
                        popoverOpen:
                            vs.openMenu === 'captions' ||
                            vs.showCanvasInfo ||
                            !!bar.querySelector('[data-flyout-panel].open'),
                    })
                ) {
                    idleHidden.set(true);
                }
            }, IDLE_CHROME_DELAY_MS);
        };
        const reveal = () => {
            idleHidden.set(false);
            schedule();
        };
        const enter = () => {
            inBar = true;
            reveal();
        };
        const leave = () => {
            inBar = false;
            schedule();
        };
        const focusLeft = () =>
            queueMicrotask(() => {
                if (!dead) reveal();
            });

        const vEvs: [string, EventListener, AddEventListenerOptions?][] = [
            ['pointermove', reveal, { passive: true }],
            ['pointerdown', reveal, { passive: true }],
            ['keydown', reveal],
        ];
        const bEvs: [string, EventListener][] = [
            ['pointerenter', enter],
            ['pointerleave', leave],
            ['focusin', reveal],
            ['focusout', focusLeft],
        ];
        for (const [e, fn, o] of vEvs) viewer.addEventListener(e, fn, o);
        for (const [e, fn] of bEvs) bar.addEventListener(e, fn);

        const sync = () => {
            const v = untrack(() => ch.view());
            const next = v.present && !v.paused;
            if (next === playing) return;
            playing = next;
            if (next) schedule();
            else reveal();
        };
        sync();
        const unsub = ch.subscribe(sync);
        return () => {
            dead = true;
            cancel();
            unsub();
            for (const [e, fn] of vEvs) viewer.removeEventListener(e, fn);
            for (const [e, fn] of bEvs) bar.removeEventListener(e, fn);
            idleHidden.set(false);
        };
    });

    effect(() => {
        const bar = barEl.get();
        const area = bar?.parentElement;
        const hidden = idleHidden.get();
        if (!bar || !area) return publishInset(ZERO_VIEWPORT_INSET);
        const publish = () => {
            if (hidden) return publishInset(ZERO_VIEWPORT_INSET);
            const box = bar.getBoundingClientRect();
            const surf = area.getBoundingClientRect();
            const top = box.top - surf.top <= surf.bottom - box.bottom;
            publishInset({
                ...ZERO_VIEWPORT_INSET,
                [top ? 'top' : 'bottom']: clampEdge(
                    top ? box.bottom - surf.top : surf.bottom - box.top,
                ),
            });
        };
        const ro = new ResizeObserver(publish);
        ro.observe(bar);
        ro.observe(area);
        publish();
        return () => {
            ro.disconnect();
            publishInset(ZERO_VIEWPORT_INSET);
        };
    });

    const smBtn = (
        glyph: IconName | (() => IconName),
        label: () => string,
        extra: Record<string, any>,
        edge?: () => string,
    ) =>
        uiButton(
            {
                square: true,
                size: 'sm',
                ghost: true,
                class: () => cx('tooltip', tipPlace(), edge?.()),
                'data-tip': label,
                'aria-label': label,
                ...extra,
            },
            icon(glyph, { size: 18 }),
        );

    const zoomBtn = (glyph: IconName, label: () => string, dir: 1 | -1) =>
        smBtn(glyph, label, {
            onpointerdown: (e: PointerEvent) => {
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                zoomAt = performance.now();
                zoomHeld = false;
                vs.holdZoom(dir);
            },
            onpointerup: releaseZoom,
            onpointercancel: releaseZoom,
            onclick: () => {
                if (zoomHeld) {
                    zoomHeld = false;
                    return;
                }
                if (dir > 0) vs.zoomIn();
                else vs.zoomOut();
            },
        });

    const navBtn = (side: 'left' | 'right', edge?: () => string) => {
        const isPrev = () => navLayout.get()[`${side}Button`] === 'previous';
        return smBtn(
            () => navLayout.get()[`${side}Icon`],
            () => (isPrev() ? m.previous_canvas() : m.next_canvas()),
            {
                onclick: () =>
                    isPrev() ? vs.previousCanvas() : vs.nextCanvas(),
                disabled: () => (isPrev() ? !vs.hasPrevious : !vs.hasNext),
            },
            edge,
        );
    };

    const choiceGroup = (getG: () => ChoiceGroup) => {
        const crowded = () => getG().choices.length > 4;
        return h(
            'div',
            'choice-controls',
            h('div', 'choice-stack', icon('Stack', { size: 14 })),
            show(crowded, () =>
                h(
                    'div',
                    'choice-select-wrap',
                    uiNativeSelect({
                        size: 'xs',
                        'aria-label': m.choice_label,
                        value: () =>
                            getG().selectedChoiceId ??
                            getResourceId(getG().choices[0]) ??
                            '',
                        options: () =>
                            getG().choices.map((c, i) => ({
                                value: getResourceId(c) ?? '',
                                label: abbr.get()
                                    ? `${i + 1}`
                                    : choiceLbl(c, i),
                            })),
                        style: 'border-radius:var(--tri-radius-controls-buttons);max-width:20rem',
                        onchange: (e: Event) => {
                            const idx = (e.currentTarget as HTMLSelectElement)
                                .selectedIndex;
                            const g = getG();
                            if (idx >= 0)
                                pickChoice(g.canvasId, g.choices[idx]);
                        },
                    }),
                ),
            ),
            h(
                'div',
                { class: () => cx('join choice-join', crowded() && 'crowded') },
                list(
                    () => getG().choices,
                    (c, i) => getResourceId(c) || i,
                    (getC, getI) => {
                        const sel = () => {
                            const g = getG();
                            const id = getResourceId(getC());
                            return g.selectedChoiceId
                                ? g.selectedChoiceId === id
                                : getI() === 0;
                        };
                        const lbl = () => choiceLbl(getC(), getI());
                        return uiButton(
                            {
                                class: () =>
                                    cx(
                                        'join-item choice-btn',
                                        !sel() && 'ghost',
                                    ),
                                size: 'xs',
                                variant: () => (sel() ? 'primary' : 'default'),
                                onclick: () =>
                                    pickChoice(getG().canvasId, getC()),
                                'aria-pressed': () => String(sel()),
                                'aria-label': () => `${getI() + 1}: ${lbl()}`,
                                title: () => (abbr.get() ? lbl() : undefined),
                            },
                            show(
                                () => abbr.get(),
                                () => () => `${getI() + 1}`,
                                () => [
                                    h(
                                        'span',
                                        {
                                            class: () =>
                                                cx(
                                                    'choice-full',
                                                    sel() && 'current',
                                                ),
                                        },
                                        lbl,
                                    ),
                                    h(
                                        'span',
                                        {
                                            class: () =>
                                                cx(
                                                    'choice-ordinal',
                                                    sel() && 'current',
                                                ),
                                        },
                                        () => `${getI() + 1}`,
                                    ),
                                ],
                            ),
                        );
                    },
                ),
            ),
        );
    };

    return show(
        () =>
            showNav() ||
            showZoom() ||
            groups.get().length > 0 ||
            isUnified() ||
            chrome.get(),
        () => {
            const el = h(
                'div',
                {
                    class: () =>
                        cx(
                            'control-bar',
                            vs.showCanvasInfo && 'elevated',
                            barWrapped.get() && 'wrapped',
                            chrome.get() && 'full-width',
                            idleHidden.get() && 'idle-hidden',
                        ),
                    'data-testid': 'control-bar',
                    ref: (n: HTMLDivElement) => barEl.set(n),
                },
                show(isUnified, () => [
                    h(
                        'div',
                        {
                            class: 'toolbar-in-bar',
                            ref: (n: HTMLDivElement) => tbEl.set(n),
                        },
                        Toolbar({ inline: () => true }),
                    ),
                    show(
                        () =>
                            shouldShowGroupDivider(
                                tbC.get(),
                                trC.get() ?? navC.get(),
                            ),
                        divV,
                    ),
                ]),
                show(
                    () => chrome.get(),
                    (ch) => [
                        Transport({
                            chrome: ch,
                            keyframes: () => keyframes.get(),
                            openDown: dockedTop,
                            onElement: (n) => trEl.set(n),
                            listOpen: () => vs.openMenu === 'captions',
                            onListOpen: (open) =>
                                vs.setOpenMenu(open ? 'captions' : null),
                        }),
                        show(
                            () => shouldShowGroupDivider(trC.get(), navC.get()),
                            divV,
                        ),
                    ],
                ),
                show(
                    () => groups.get().length > 0 || hasCenter(),
                    () =>
                        h(
                            'div',
                            {
                                class: 'nav-cluster',
                                ref: (n: HTMLDivElement) => navEl.set(n),
                            },
                            show(() => leftG.get(), choiceGroup),
                            show(
                                () =>
                                    leftG.get() &&
                                    (hasCenter() || rightG.get()),
                                divV,
                            ),
                            show(hasCenter, () =>
                                h(
                                    'div',
                                    'center-controls',
                                    show(showZoom, () =>
                                        h(
                                            'div',
                                            'btn-row',
                                            zoomBtn(
                                                'MagnifyingGlassMinus',
                                                m.zoom_out,
                                                -1,
                                            ),
                                            zoomBtn(
                                                'MagnifyingGlassPlus',
                                                m.zoom_in,
                                                1,
                                            ),
                                            smBtn(
                                                'House',
                                                m.fit_to_viewer,
                                                { onclick: () => vs.fitView() },
                                                () =>
                                                    showNav() ||
                                                    showInfo.get() ||
                                                    rightG.get()
                                                        ? ''
                                                        : 'tt-edge-end',
                                            ),
                                        ),
                                    ),
                                    show(
                                        () =>
                                            showZoom() &&
                                            (showNav() || showInfo.get()),
                                        divV,
                                    ),
                                    show(
                                        () => showInfo.get() && !showNav(),
                                        () =>
                                            h(
                                                'div',
                                                'btn-row',
                                                CanvasInfoPopover({
                                                    tooltipPlacement: tipPlace,
                                                    tooltipEdgeClass: () =>
                                                        rightG.get()
                                                            ? ''
                                                            : 'tt-edge-end',
                                                }),
                                            ),
                                    ),
                                    show(showNav, () =>
                                        h(
                                            'div',
                                            'btn-row',
                                            navBtn('left'),
                                            CanvasMenu({
                                                openDown: dockedTop,
                                                tooltipPlacement: tipPlace,
                                            }),
                                            CanvasInfoPopover({
                                                tooltipPlacement: tipPlace,
                                            }),
                                            navBtn('right', () =>
                                                rightG.get()
                                                    ? ''
                                                    : 'tt-edge-end',
                                            ),
                                        ),
                                    ),
                                ),
                            ),
                            show(
                                () =>
                                    rightG.get() &&
                                    (hasCenter() || leftG.get()),
                                divV,
                            ),
                            show(() => rightG.get(), choiceGroup),
                        ),
                ),
            );
            effect(() => () => {
                barEl.set(null);
                tbEl.set(null);
                trEl.set(null);
                navEl.set(null);
            });
            return el;
        },
    );
}
