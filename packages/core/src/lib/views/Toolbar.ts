import {
    attachAction,
    cx,
    h,
    icon,
    list,
    pluginIcon,
    pluginMountHost,
    show,
    uiButton,
} from '../dom.js';
import { computed, effect, getCtx, signal } from '../reactive.js';
import type { IconName } from '../generated/icons.js';
import { getMessages, resolveChromeName } from '../state/i18n.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import type { BarMenu } from '../types/config.js';
import type { IconDescriptor } from '../types/plugin.js';
import { dismissible, panelToggleSelector } from '../utils/dismissible.js';
import {
    FOCUS_MEMORY_KEY,
    focusIsOrphaned,
    type FocusMemory,
} from '../utils/focusMemory.js';
import { nextRovingIndex } from '../utils/roving.js';

const TOOLBAR_MENUS = [
    'gallery',
    'viewing-mode',
    'sequence',
    'locale',
] as const satisfies readonly BarMenu[];

type MenuRow = {
    key: string;
    icon?: IconName;
    label: string;
    checked: boolean;
    onclick: () => void;
    lang?: string;
    role?: 'menuitemradio' | 'menuitemcheckbox';
    textStart?: boolean;
};

type Entry =
    | {
          key: string;
          flyout: (typeof TOOLBAR_MENUS)[number];
          label: string;
          name?: string;
          glyph: IconName;
          badge?: string | number;
          wide?: boolean;
          rows: MenuRow[];
      }
    | {
          key: string;
          flyout?: undefined;
          icon: IconName;
          tip: string | (() => string);
          label: string | (() => string);
          pressed: boolean;
          panel?: string;
          indicator?: boolean;
          onclick: () => void;
      };

function inlineRowsCap(el: HTMLUListElement): string {
    const items = Array.from(el.children) as HTMLElement[];
    const n = items.length;
    if (n < 2) return '';
    const bar = el.closest('.control-bar') as HTMLElement | null;
    const container =
        (bar?.offsetParent as HTMLElement | null) ?? bar?.parentElement;
    if (!bar || !container) return '';
    const bs = getComputedStyle(bar);
    const avail =
        container.clientWidth -
        (parseFloat(bs.left) || 0) -
        (parseFloat(bs.right) || 0) -
        (parseFloat(bs.paddingLeft) || 0) -
        (parseFloat(bs.paddingRight) || 0);
    if (avail <= 0) return '';
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    let sum = 0;
    let widest = 0;
    for (const it of items) {
        const w = it.getBoundingClientRect().width;
        sum += w;
        if (w > widest) widest = w;
    }
    const natural = sum + gap * (n - 1);
    if (natural <= avail) return '';
    const perRow = Math.ceil(n / Math.ceil(natural / avail));
    return `${perRow * widest + (perRow - 1) * gap + 1}px`;
}

export function Toolbar(opts?: {
    docked?: () => boolean;
    inline?: () => boolean;
}): HTMLElement {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const focusMemory = getCtx<FocusMemory>(FOCUS_MEMORY_KEY);
    const m = getMessages();

    const docked = () => opts?.docked?.();
    const inline = () => opts?.inline?.();
    const isOpen = () => vs.toolbarOpen;
    const side = () => vs.config.toolbar?.side || 'left';
    const isTop = () => vs.config.toolbar?.anchor === 'top';
    const pos = () => (isTop() ? `top-${side()}` : side());
    const awayEdge = () =>
        inline()
            ? vs.config.nav?.edge === 'top'
                ? 'bottom'
                : 'top'
            : isTop()
              ? 'bottom'
              : side() === 'left'
                ? 'right'
                : 'left';
    const tipPlace = () => `place-${awayEdge()}`;
    const flyPlace = () => {
        const e = awayEdge();
        return e === 'top' ? 'up' : e === 'bottom' ? 'down' : e;
    };

    const settled = signal(false);
    const animating = signal(false);
    let firstRun = true;

    const annoCount = () =>
        vs.manifestId &&
        vs.canvasId &&
        vs.annotatableCanvasIds.includes(vs.canvasId)
            ? vs.getAnnotations(vs.manifestId, vs.canvasId).length
            : 0;

    const setGallery = (p: string) => {
        if (p === 'off') {
            if (vs.showThumbnailGallery) vs.toggleThumbnailGallery();
            return;
        }
        vs.setDockSide(p);
        if (!vs.showThumbnailGallery) vs.toggleThumbnailGallery();
    };

    // Kept out of visibleEntries: the count changes with every canvas.
    const hasAnnotations = computed(() => annoCount() > 0);
    const annoTip = () => {
        const ac = annoCount();
        const base = vs.showAnnotations
            ? m.hide_annotations()
            : m.show_annotations();
        return ac > 0 ? `${base} (${ac})` : base;
    };
    const text = (v: string | (() => string)) =>
        typeof v === 'function' ? v() : v;

    const visibleEntries = computed((): Entry[] => {
        const cfg = vs.config.toolbar || {};
        const vm = vs.viewingMode;
        const gp = vs.showThumbnailGallery ? vs.dockSide : 'off';
        const out: Entry[] = [];
        const add = (cond: boolean, e: Entry) => cond && out.push(e);

        add(cfg.showCollection !== false && vs.hasCollection, {
            key: 'collection',
            icon: 'Folder',
            tip: m.collection_title(),
            label: m.toggle_collection(),
            pressed: vs.showCollectionPanel,
            panel: 'collection',
            indicator: true,
            onclick: () => vs.toggleCollectionPanel(),
        });
        add(cfg.showSearch !== false, {
            key: 'search',
            icon: 'MagnifyingGlass',
            tip: m.search(),
            label: m.toggle_search(),
            pressed: vs.showSearchPanel,
            panel: 'search',
            onclick: () => vs.toggleSearchPanel(),
        });
        add(cfg.showGallery !== false, {
            key: 'gallery',
            flyout: 'gallery',
            label: m.gallery_label(),
            glyph: 'Slideshow',
            rows: (
                [
                    ['top', 'CaretUp', m.gallery_placement_top()],
                    ['bottom', 'CaretDown', m.gallery_placement_bottom()],
                    ['left', 'CaretLeft', m.gallery_placement_left()],
                    ['right', 'CaretRight', m.gallery_placement_right()],
                    ['off', 'EyeSlash', m.gallery_placement_off()],
                ] as const
            ).map(([p, ic, label]) => ({
                key: p,
                icon: ic,
                label,
                checked: gp === p,
                onclick: () => setGallery(p),
            })),
        });
        add(
            vs.config.showStructures !== false &&
                cfg.showStructures !== false &&
                vs.nonSequenceStructures.length > 0,
            {
                key: 'structures',
                icon: 'ListBullets',
                tip: m.structures_title(),
                label: m.toggle_structures(),
                pressed: vs.showStructuresPanel,
                panel: 'structures',
                onclick: () => vs.toggleStructuresPanel(),
            },
        );
        add(cfg.showViewingMode !== false, {
            key: 'viewing-mode',
            flyout: 'viewing-mode',
            label: m.viewing_mode_label(),
            glyph:
                vm === 'paged'
                    ? 'BookOpen'
                    : vm === 'continuous'
                      ? 'Scroll'
                      : 'File',
            rows: (
                [
                    ['individuals', 'File', m.viewing_mode_individuals()],
                    ['paged', 'BookOpen', m.viewing_mode_paged()],
                    ['continuous', 'Scroll', m.viewing_mode_continuous()],
                ] as const
            )
                .map(
                    ([mode, ic, label]): MenuRow => ({
                        key: mode,
                        icon: ic,
                        label,
                        checked: vm === mode,
                        onclick: () => vs.setViewingMode(mode),
                    }),
                )
                .concat(
                    vm === 'paged'
                        ? {
                              key: 'shift-pairing',
                              icon: 'ArrowsLeftRight',
                              label: m.viewing_mode_shift_pairing(),
                              checked: vs.pagedOffset === 1,
                              onclick: () => vs.togglePagedOffset(),
                              role: 'menuitemcheckbox',
                              textStart: true,
                          }
                        : [],
                ),
        });
        if (vs.sequenceCount > 1) {
            const ss = vs.sequenceStructures;
            const badge = vs.sequenceCount > 99 ? '99+' : vs.sequenceCount;
            out.push({
                key: 'sequence-picker',
                flyout: 'sequence',
                label: m.sequence_label(),
                name: m.sequence_count({ count: badge }),
                glyph: 'Stack',
                badge,
                wide: true,
                rows: Array.from(
                    { length: ss.length || vs.sequenceCount },
                    (_, i) => ({
                        key: String(i),
                        icon: 'Stack',
                        label: ss[i]?.label || `${m.sequence_label()} ${i + 1}`,
                        checked: vs.selectedSequenceIndex === i,
                        onclick: () => vs.setSequenceIndex(i),
                    }),
                ),
            });
        }
        const locales = vs.availableLocales;
        if (cfg.showLocalePicker !== false && locales.length > 1) {
            out.push({
                key: 'locale',
                flyout: 'locale',
                label: m.locale_label(),
                glyph: 'Translate',
                wide: true,
                rows: locales.map((tag) => {
                    let name = tag;
                    try {
                        const d = new Intl.DisplayNames([tag], {
                            type: 'language',
                        }).of(tag);
                        if (d) name = d;
                    } catch {
                        // Fall back to raw BCP-47 tag
                    }
                    return {
                        key: tag,
                        label: name,
                        checked: vs.activeLocale === tag,
                        onclick: () => vs.setLocale(tag),
                        lang: tag,
                    };
                }),
            });
        }
        const fsLabel = vs.isFullScreen
            ? m.exit_full_screen()
            : m.enter_full_screen();
        add(cfg.showFullscreen !== false, {
            key: 'fullscreen',
            icon: vs.isFullScreen ? 'CornersIn' : 'CornersOut',
            tip: fsLabel,
            label: fsLabel,
            pressed: vs.isFullScreen,
            onclick: () => vs.toggleFullScreen(),
        });
        add(cfg.showAnnotations !== false && hasAnnotations.get(), {
            key: 'annotations',
            icon: 'ChatCenteredText',
            tip: annoTip,
            label: annoTip,
            pressed: vs.showAnnotations,
            panel: 'annotations',
            onclick: () => vs.toggleAnnotations(),
        });
        add(cfg.showInfo !== false, {
            key: 'metadata',
            icon: 'Info',
            tip: m.metadata(),
            label: m.toggle_metadata(),
            pressed: vs.showMetadataPanel,
            panel: 'metadata',
            onclick: () => vs.toggleMetadataPanel(),
        });
        return out;
    });

    const pluginButtons = computed(() =>
        vs.pluginMenuButtons
            .filter((b) => b.isVisible?.() !== false)
            .sort((a, b) => (a.order ?? 100) - (b.order ?? 100)),
    );

    const openedMenus = new Set<BarMenu>();
    const openMenu = () => {
        const om = vs.openMenu;
        if (om) openedMenus.add(om);
        return om;
    };

    const closeAll = () => {
        if (TOOLBAR_MENUS.includes(vs.openMenu as any)) vs.setOpenMenu(null);
        vs.closePluginFlyouts();
    };

    const onFlyoutKey = (e: KeyboardEvent) => {
        const menu = e.currentTarget as HTMLElement;
        const items = Array.from(
            menu.querySelectorAll<HTMLElement>(
                '[role="menuitemradio"],[role="menuitemcheckbox"]',
            ),
        );
        const root = menu.getRootNode() as Document | ShadowRoot;
        const next = nextRovingIndex(
            e.key,
            items.indexOf(root.activeElement as HTMLElement),
            items.length,
        );
        if (next < 0) return;
        e.preventDefault();
        items[next].focus();
    };

    const flyToggle = (p: {
        anchor: () => string;
        label: () => string;
        name?: () => string | undefined;
        haspopup: 'menu' | 'dialog';
        open: () => boolean;
        onclick: () => void;
        glyph?: () => IconName | undefined;
        desc?: () => IconDescriptor | undefined;
        pid?: () => string | undefined;
        badge?: () => string | number | undefined;
        edge: () => string;
    }) =>
        h(
            'button',
            {
                class: () =>
                    cx(
                        'tri-menu-item tooltip',
                        tipPlace(),
                        p.edge(),
                        p.badge?.() !== undefined && 'indicator',
                        p.open() && 'is-active',
                    ),
                'data-tip': p.label,
                'data-flyout-toggle': true,
                'data-plugin-toggle': p.pid,
                'aria-label': () => p.name?.() ?? p.label(),
                'aria-haspopup': p.haspopup,
                'aria-controls': () => `tri-flyout-${p.anchor()}`,
                'aria-expanded': () => String(p.open()),
                style: () => `anchor-name: --anchor-${p.anchor()};`,
                onclick: p.onclick,
            },
            show(
                () => p.badge?.() !== undefined,
                () =>
                    h('span', 'indicator-item count-badge', () => p.badge?.()),
            ),
            show(() => p.glyph?.(), icon),
            show(() => p.desc?.(), pluginIcon),
        );

    const toggleSel = () =>
        `[data-toolbar-toggle="${isOpen() ? 'close' : 'open'}"]`;
    // Hiding the focused toggle would drop focus, so hand it to the one now shown.
    const toggleMenu = (e: MouseEvent) => {
        const had = (e.currentTarget as HTMLElement).matches(':focus');
        vs.toggleToolbar();
        if (had)
            requestAnimationFrame(() =>
                rootEl.querySelector<HTMLElement>(toggleSel())?.focus(),
            );
    };

    const actionsEl = h(
        'ul',
        {
            class: () =>
                cx(
                    'tri-menu actions',
                    (isTop() || inline()) && 'horizontal',
                    !inline() && pos(),
                    docked() && 'docked',
                    inline() && 'inline',
                    inline() &&
                        !settled.get() &&
                        !(animating.get() && !isOpen()) &&
                        'collapsed',
                ),
        },
        show(
            () => vs.showToggle && !inline(),
            () =>
                h(
                    'li',
                    null,
                    h(
                        'button',
                        {
                            class: () =>
                                cx('tri-menu-item tooltip', tipPlace()),
                            'data-tip': m.close_menu,
                            'aria-label': m.close_menu,
                            'data-toolbar-toggle': 'close',
                            onclick: toggleMenu,
                        },
                        icon('X'),
                    ),
                ),
        ),
        list(
            () => visibleEntries.get(),
            (e) => e.key,
            (getE, getI) => {
                const edge = () =>
                    getI() === 0 && inline() ? 'tt-edge-start' : '';
                if (!getE().flyout) {
                    const e = () =>
                        getE() as Extract<Entry, { flyout?: undefined }>;
                    return h(
                        'li',
                        null,
                        h(
                            'button',
                            {
                                class: () =>
                                    cx(
                                        'tri-menu-item tooltip',
                                        tipPlace(),
                                        edge(),
                                        e().indicator && 'indicator',
                                        e().pressed && 'is-active',
                                    ),
                                'data-tip': () => text(e().tip),
                                'aria-label': () => text(e().label),
                                'aria-pressed': () => String(e().pressed),
                                'data-panel-toggle': () => e().panel,
                                onclick: () => e().onclick(),
                            },
                            icon(() => e().icon),
                        ),
                    );
                }
                const f = () => getE() as Extract<Entry, { flyout: BarMenu }>;
                const isMenuOpen = () => openMenu() === f().flyout;
                const li = h(
                    'li',
                    null,
                    flyToggle({
                        anchor: () => f().flyout,
                        label: () => f().label,
                        name: () => f().name,
                        haspopup: 'menu',
                        open: isMenuOpen,
                        onclick: () => vs.toggleMenu(f().flyout),
                        glyph: () => f().glyph,
                        badge: () => f().badge,
                        edge,
                    }),
                    h(
                        'ul',
                        {
                            id: () => `tri-flyout-${f().flyout}`,
                            'data-flyout-panel': true,
                            role: 'menu',
                            tabIndex: -1,
                            'aria-label': () => f().label,
                            class: () =>
                                cx(
                                    'tri-menu tri-menu-surface menu-flyout',
                                    flyPlace(),
                                    f().wide && 'wide',
                                    isMenuOpen() && 'open',
                                ),
                            style: () =>
                                `position-anchor: --anchor-${f().flyout};`,
                            onkeydown: onFlyoutKey,
                        },
                        list(
                            () => {
                                void openMenu();
                                return openedMenus.has(f().flyout)
                                    ? f().rows
                                    : [];
                            },
                            (r) => r.key,
                            (getR) =>
                                h(
                                    'li',
                                    { role: 'none' },
                                    h(
                                        'button',
                                        {
                                            class: () =>
                                                cx(
                                                    'tri-menu-item',
                                                    getR().textStart &&
                                                        'text-start',
                                                    getR().checked &&
                                                        'is-active',
                                                ),
                                            role: () =>
                                                getR().role ?? 'menuitemradio',
                                            lang: () => getR().lang,
                                            'aria-checked': () =>
                                                String(getR().checked),
                                            onclick: () => getR().onclick(),
                                        },
                                        show(
                                            () => getR().icon,
                                            (ic) => icon(ic, { size: 16 }),
                                        ),
                                        h('span', null, () => getR().label),
                                        show(
                                            () => getR().checked,
                                            () => icon('Check', { size: 16 }),
                                        ),
                                    ),
                                ),
                        ),
                    ),
                );
                attachAction(li, dismissible, () => ({
                    onDismiss: closeAll,
                    escape: false,
                    focusOnMount: false,
                    outsidePointer: isMenuOpen(),
                }));
                return li;
            },
        ),
        show(
            () =>
                visibleEntries.get().some((e) => e.flyout !== 'sequence') &&
                pluginButtons.get().length > 0,
            () =>
                h('li', {
                    class: () =>
                        cx('divider', (isTop() || inline()) && 'horizontal'),
                    role: 'separator',
                    'aria-hidden': 'true',
                }),
        ),
        list(
            () => pluginButtons.get(),
            (b) => b.id,
            (getB, getI) => {
                const edge = () =>
                    !visibleEntries.get().length && getI() === 0 && inline()
                        ? 'tt-edge-start'
                        : '';
                const tip = () => {
                    const b = getB();
                    return b.label?.() ?? resolveChromeName(m, b.tooltip);
                };
                const active = () => getB().isActive?.() ?? false;
                const getFly = () => {
                    const b = getB();
                    return b.pluginId &&
                        vs.getPluginTarget(b.pluginId) === 'flyout' &&
                        b.flyoutDomId
                        ? vs.pluginFlyouts.find(
                              (fl) => fl.domId === b.flyoutDomId,
                          )
                        : undefined;
                };
                const li = h(
                    'li',
                    null,
                    show(
                        getFly,
                        (fly) => [
                            flyToggle({
                                anchor: () => fly().domId,
                                label: tip,
                                haspopup: 'dialog',
                                open: active,
                                onclick: () => getB().onClick(),
                                desc: () => getB().iconDescriptor,
                                pid: () => getB().pluginId,
                                edge,
                            }),
                            h(
                                'div',
                                {
                                    id: () => `tri-flyout-${fly().domId}`,
                                    class: () =>
                                        cx(
                                            'menu-flyout',
                                            flyPlace(),
                                            active() && 'open',
                                        ),
                                    'data-flyout-panel': true,
                                    role: 'dialog',
                                    'aria-label': tip,
                                    style: () =>
                                        `position-anchor: --anchor-${fly().domId};`,
                                },
                                show(
                                    () => fly().mount && active(),
                                    () => pluginMountHost(() => fly().mount!),
                                ),
                            ),
                        ],
                        () => {
                            const panelId = () => {
                                const pid = getB().pluginId;
                                const id = pid && `${pid}:panel`;
                                return id &&
                                    vs.pluginPanels.some((p) => p.id === id)
                                    ? id
                                    : undefined;
                            };
                            return h(
                                'button',
                                {
                                    class: () =>
                                        cx(
                                            'tri-menu-item tooltip',
                                            tipPlace(),
                                            edge(),
                                            active() && 'is-active',
                                        ),
                                    'data-tip': tip,
                                    'aria-label': tip,
                                    'aria-pressed': () =>
                                        panelId()
                                            ? String(active())
                                            : undefined,
                                    'data-plugin-toggle': () => getB().pluginId,
                                    'data-panel-toggle': panelId,
                                    onclick: () => getB().onClick(),
                                },
                                show(() => getB().iconDescriptor, pluginIcon),
                            );
                        },
                    ),
                );
                attachAction(li, dismissible, () => {
                    const fl = getFly();
                    return {
                        onDismiss: closeAll,
                        escape: false,
                        focusOnMount: false,
                        outsidePointer:
                            !!fl && active() && fl.dismiss !== 'explicit',
                    };
                });
                return li;
            },
        ),
    );

    const shellEl = h(
        'div',
        {
            inert: () => !isOpen(),
            class: () => {
                const p = pos();
                const inl = inline();
                const open = isOpen();
                const top = isTop();
                return cx(
                    'toolbar-shell',
                    !inl && (top ? p : 'side'),
                    docked() && 'docked',
                    inl && 'inline',
                    !inl &&
                        (open
                            ? top
                                ? 'open-top'
                                : 'open-side'
                            : top
                              ? 'closed-top'
                              : `closed-${p}`),
                    inl && !open && 'inline-closed',
                    inl && settled.get() && 'settled',
                );
            },
        },
        actionsEl,
    );

    const rootEl = h(
        'div',
        {
            class: () =>
                cx(
                    'toolbar-root',
                    pos(),
                    !isTop() && 'side',
                    docked() && 'docked',
                    inline() && 'inline',
                ),
        },
        shellEl,
        show(
            () => inline() && vs.showToggle,
            () =>
                h(
                    'button',
                    {
                        class: () =>
                            cx(
                                'tri-menu-item inline-toggle tooltip',
                                tipPlace(),
                                !isOpen() && 'tt-edge-start',
                            ),
                        'data-tip': () =>
                            isOpen() ? m.close_menu() : m.open_menu(),
                        'aria-label': () =>
                            isOpen() ? m.close_menu() : m.open_menu(),
                        'aria-expanded': () => String(isOpen()),
                        'data-toolbar-toggle': () =>
                            isOpen() ? 'close' : 'open',
                        onclick: () => vs.toggleToolbar(),
                    },
                    icon(() => (isOpen() ? 'X' : 'List')),
                ),
        ),
        show(
            () => vs.showToggle && !docked() && !inline(),
            () =>
                uiButton(
                    {
                        square: true,
                        size: 'sm',
                        class: () =>
                            cx(
                                'handle tooltip',
                                side() === 'left'
                                    ? 'place-right'
                                    : 'place-left',
                                isOpen() && 'invisible',
                                isTop() && 'top',
                                side() === 'left' ? 'start' : 'end',
                            ),
                        style: '--size:var(--ui-hit,2rem);',
                        inert: isOpen,
                        'aria-label': m.open_menu,
                        'data-tip': m.open_menu,
                        'data-toolbar-toggle': 'open',
                        onclick: toggleMenu,
                    },
                    icon('List', { size: 20 }),
                ),
        ),
    );

    effect(() => {
        if (!inline()) return;
        if (!settled.get()) {
            actionsEl.style.maxWidth = '';
            return;
        }
        const bar = actionsEl.closest('.control-bar') as HTMLElement | null;
        const container =
            (bar?.offsetParent as HTMLElement | null) ?? bar?.parentElement;
        const run = () => {
            actionsEl.style.maxWidth = inlineRowsCap(actionsEl);
        };
        const ro = new ResizeObserver(run);
        if (container) ro.observe(container);
        const mo = new MutationObserver(run);
        mo.observe(actionsEl, { childList: true });
        run();
        return () => {
            ro.disconnect();
            mo.disconnect();
        };
    });

    effect(() => {
        const open = isOpen();
        if (!inline()) {
            settled.set(false);
            animating.set(false);
            return;
        }
        if (firstRun) {
            firstRun = false;
            settled.set(open);
            return;
        }
        settled.set(false);
        animating.set(true);
        let raf = 0;
        if (open) {
            shellEl.style.maxWidth = 'none';
            const w = actionsEl.offsetWidth;
            shellEl.style.maxWidth = '0px';
            raf = requestAnimationFrame(() => {
                shellEl.style.maxWidth = `${w}px`;
            });
        } else {
            const w = actionsEl.offsetWidth;
            actionsEl.style.width = `${w}px`;
            shellEl.style.maxWidth = `${w}px`;
            void shellEl.offsetWidth;
            shellEl.style.maxWidth = '0px';
        }
        const id = setTimeout(() => {
            shellEl.style.maxWidth = '';
            actionsEl.style.width = '';
            animating.set(false);
            settled.set(open);
        }, 240);
        return () => {
            if (raf) cancelAnimationFrame(raf);
            clearTimeout(id);
        };
    });

    effect(() => {
        const name = openMenu();
        if (!name) return;
        requestAnimationFrame(() => {
            if (vs.openMenu !== name) return;
            rootEl
                .querySelector('[data-flyout-panel].open')
                ?.querySelector<HTMLElement>(
                    '[role="menuitemradio"],[role="menuitemcheckbox"],[role="menuitem"],button,[href],input,select',
                )
                ?.focus();
        });
    });

    effect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                const toggle = rootEl.querySelector<HTMLElement>(
                    '[data-flyout-toggle][aria-expanded="true"]',
                );
                closeAll();
                toggle?.focus();
            }
        };
        window.addEventListener('keydown', onKey);
        if (focusMemory) {
            const prev = focusMemory.lastFocused();
            const pid = prev?.dataset.panelToggle;
            if (prev && (pid || prev.dataset.toolbarToggle)) {
                queueMicrotask(() => {
                    if (
                        !prev.isConnected &&
                        rootEl.isConnected &&
                        focusIsOrphaned(rootEl)
                    ) {
                        rootEl
                            .querySelector<HTMLElement>(
                                pid ? panelToggleSelector(pid) : toggleSel(),
                            )
                            ?.focus();
                    }
                });
            }
        }
        return () => window.removeEventListener('keydown', onKey);
    });

    return rootEl;
}
