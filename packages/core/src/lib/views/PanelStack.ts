import {
    attachAction,
    cx,
    h,
    icon,
    pluginIcon,
    show,
    uiButton,
} from '../dom.js';
import {
    captureContext,
    effectRoot,
    getCtx,
    onCleanup,
    onPause,
    pausable,
    runWithContext,
    signal,
    syncEffect,
    untrack,
    type Pausable,
    type Signal,
} from '../reactive.js';
import { getMessages } from '../state/i18n.js';
import { useBooted, useReducedMotion } from '../state/reducedMotion.js';
import { dismissible, panelToggleSelector } from '../utils/dismissible.js';
import { FOCUS_MEMORY_KEY, type FocusMemory } from '../utils/focusMemory.js';
import type { IconName } from '../generated/icons.js';
import type { IconDescriptor } from '../types/plugin.js';

export interface PanelStackItem {
    id: string;
    title: string;
    iconName?: IconName;
    iconDescriptor?: IconDescriptor;
    render: () => Node;
    close?: () => void;
    dialog?: boolean;
    fills?: boolean;
}

const FLY_MS = 200;
const FLY_PX = 32;
const CUBIC_OUT = 'cubic-bezier(0.33,1,0.68,1)';

export function PanelStack(opts: {
    panels: () => PanelStackItem[];
    closeAlign?: () => 'start' | 'end';
    side?: () => 'left' | 'right' | 'bottom';
}): HTMLElement {
    const m = getMessages();
    const rm = useReducedMotion();
    const fm = getCtx<FocusMemory>(FOCUS_MEMORY_KEY);
    const booted = useBooted();
    const ctx = captureContext();
    const stack = h('div', 'panel-stack');

    const renderSlot = (gp: () => PanelStackItem): HTMLElement => {
        const dismissal: { dismiss?: () => void } = {};
        const content = gp().render();
        const section = h(
            'section',
            {
                'data-panel-id': () => gp().id,
                class: () => cx('section', gp().fills && 'fills'),
                role: () => (gp().dialog ? 'dialog' : undefined),
                'aria-label': () => (gp().dialog ? gp().title : undefined),
            },
            h(
                'div',
                {
                    class: () =>
                        cx(
                            'header',
                            opts.closeAlign?.() === 'start' && 'close-start',
                        ),
                },
                show(
                    () => gp().iconDescriptor,
                    (d) => h('span', 'icon', pluginIcon(d, { size: 18 })),
                    () =>
                        show(
                            () => gp().iconName,
                            (name) =>
                                h(
                                    'span',
                                    'icon',
                                    icon(name, {
                                        size: 18,
                                        weight: 'bold',
                                    }),
                                ),
                        ),
                ),
                h('span', 'title', () => gp().title),
                show(
                    () => gp().close,
                    () =>
                        uiButton(
                            {
                                class: 'panel-close',
                                size: 'xs',
                                circle: true,
                                ghost: true,
                                onclick: () => dismissal.dismiss?.(),
                                'aria-label': () => m.close(),
                            },
                            icon('X', { size: 16 }),
                        ),
                ),
            ),
            h('div', 'content', content),
        );

        attachAction(section, dismissible, () => {
            const p = gp();
            return {
                onDismiss: () => p.close?.(),
                controls: dismissal,
                invokerSelector: panelToggleSelector(p.id),
                focusMemory: fm,
                escape: !!p.close,
                outsidePointer: false,
                focusOnMount: p.close ? ('orphaned' as const) : false,
            };
        });

        const slot = h(
            'div',
            { class: () => cx('panel-slot', gp().fills && 'fills') },
            section,
        );
        return slot;
    };

    type Entry = {
        item: Signal<PanelStackItem>;
        node: HTMLElement;
        group: Pausable<HTMLElement>;
        dispose: () => void;
        out: Animation | null;
        flip: Animation | null;
        unfix?: () => void;
    };
    const entries = new Map<string, Entry>();
    const motion = () => !rm.current && typeof stack.animate === 'function';
    const flyFrames = (base = ''): Keyframe[] => {
        const s = opts.side?.() ?? 'right';
        const x = s === 'left' ? -FLY_PX : s === 'right' ? FLY_PX : 0;
        const y = s === 'bottom' ? FLY_PX : 0;
        return [
            { opacity: 0, transform: `${base} translate(${x}px,${y}px)` },
            { opacity: 1, transform: base || 'none' },
        ];
    };
    const flyIn = (e: Entry, from = 0) => {
        const a = e.node.animate(flyFrames(), {
            duration: FLY_MS,
            easing: CUBIC_OUT,
        });
        a.currentTime = from;
    };

    const create = (p: PanelStackItem): Entry => {
        const item = signal(p);
        let group!: Pausable<HTMLElement>;
        const dispose = effectRoot(() => {
            group = pausable(() =>
                runWithContext(ctx, () => renderSlot(() => item.get())),
            );
        });
        return {
            item,
            node: group.value,
            group,
            dispose,
            out: null,
            flip: null,
        };
    };

    const drop = (k: string, e: Entry) => {
        if (entries.get(k) === e) entries.delete(k);
        e.dispose();
        e.node.remove();
    };

    // Takes leaving slots out of flow where they stand, so the panels below close up under them.
    const leave = (gone: [string, Entry][], from: Map<Entry, DOMRect>) => {
        const pinned: [string, Entry, DOMRect][] = [];
        for (const [k, e] of gone) {
            e.node.inert = true;
            e.group.pause();
            const r = from.get(e);
            if (!r) {
                drop(k, e);
                continue;
            }
            const st = e.node.style;
            const saved = [st.position, st.width, st.height, st.transform];
            e.unfix = () => {
                [st.position, st.width, st.height, st.transform] = saved;
            };
            st.width = `${r.width}px`;
            st.height = `${r.height}px`;
            st.position = 'absolute';
            pinned.push([k, e, r]);
        }
        for (const [k, e, r] of pinned) {
            const to = e.node.getBoundingClientRect();
            const t =
                r.left !== to.left || r.top !== to.top
                    ? `translate(${r.left - to.left}px,${r.top - to.top}px)`
                    : '';
            e.node.style.transform = t;
            e.out = e.node.animate(flyFrames(t).reverse(), {
                duration: FLY_MS,
                easing: CUBIC_OUT,
                fill: 'forwards',
            });
            e.out.onfinish = () => drop(k, e);
        }
    };

    const reenter = (e: Entry) => {
        const at = Number(e.out?.currentTime ?? FLY_MS);
        e.out?.cancel();
        e.out = null;
        e.unfix?.();
        e.unfix = undefined;
        e.node.inert = false;
        e.group.resume();
        if (motion()) flyIn(e, Math.max(0, FLY_MS - at));
    };

    let first = true;
    syncEffect(() => {
        const list = opts.panels();
        untrack(() => {
            const animate = !first && motion() && stack.isConnected;
            const before = new Map<Entry, DOMRect>();
            if (animate)
                for (const e of entries.values())
                    if (!e.out) before.set(e, e.node.getBoundingClientRect());

            const keep = new Set(list.map((p) => p.id));
            leave(
                [...entries].filter(([k, e]) => !keep.has(k) && !e.out),
                before,
            );

            const leaving = new Set<Node>();
            for (const e of entries.values()) if (e.out) leaving.add(e.node);
            let cursor: Node | null = null;
            for (const p of list) {
                let e = entries.get(p.id);
                if (e?.out) reenter(e);
                if (e) e.item.set(p);
                else {
                    const added = (e = create(p));
                    entries.set(p.id, added);
                    if (first ? booted() && motion() : animate) flyIn(added);
                    if (!first)
                        queueMicrotask(() =>
                            added.node.firstElementChild?.scrollIntoView?.({
                                behavior: rm.current ? 'auto' : 'smooth',
                                block: 'nearest',
                            }),
                        );
                }
                let at: Node | null = cursor
                    ? cursor.nextSibling
                    : stack.firstChild;
                // A leaving slot stays where it was fixed in place.
                while (at && at !== e.node && leaving.has(at))
                    at = at.nextSibling;
                if (e.node !== at) stack.insertBefore(e.node, at);
                cursor = e.node;
            }

            for (const [e, r] of before) {
                if (e.out) continue;
                e.flip?.cancel();
                const n = e.node.getBoundingClientRect();
                const dx = r.left - n.left;
                const dy = r.top - n.top;
                if (dx || dy)
                    e.flip = e.node.animate(
                        [
                            { transform: `translate(${dx}px,${dy}px)` },
                            { transform: 'none' },
                        ],
                        { duration: FLY_MS, easing: CUBIC_OUT },
                    );
            }
        });
        first = false;
    });

    // The column closing takes its panels out with it.
    let swept: Animation[] = [];
    onPause((paused) => {
        if (paused) {
            if (!motion()) return;
            swept = [...entries.values()]
                .filter((e) => !e.out)
                .map((e) =>
                    e.node.animate(flyFrames().reverse(), {
                        duration: FLY_MS,
                        easing: CUBIC_OUT,
                        fill: 'forwards',
                    }),
                );
        } else {
            for (const a of swept) {
                a.reverse();
                a.onfinish = () => a.cancel();
            }
            swept = [];
        }
    });

    onCleanup(() => {
        for (const [k, e] of entries) drop(k, e);
    });

    return stack;
}
