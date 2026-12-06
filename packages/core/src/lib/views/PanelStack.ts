import {
    attachAction,
    cx,
    h,
    icon,
    list,
    pluginIcon,
    show,
    uiButton,
} from '../dom';
import { getCtx } from '../reactive';
import { getMessages } from '../state/i18n.svelte';
import { useReducedMotion } from '../state/reducedMotion';
import { dismissible, panelToggleSelector } from '../utils/dismissible';
import { FOCUS_MEMORY_KEY, type FocusMemory } from '../utils/focusMemory';
import type { IconName } from '../generated/icons';
import type { IconDescriptor } from '../types/plugin';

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

export function PanelStack(opts: {
    panels: () => PanelStackItem[];
    closeAlign?: () => 'start' | 'end';
    side?: () => 'left' | 'right' | 'bottom';
}): HTMLElement {
    const m = getMessages();
    const rm = useReducedMotion();
    const fm = getCtx<FocusMemory>(FOCUS_MEMORY_KEY);
    let mounted = false;
    queueMicrotask(() => {
        mounted = true;
    });

    return h(
        'div',
        'panel-stack',
        list(
            opts.panels,
            (p) => p.id,
            (gp) => {
                const dismissal: { dismiss?: () => void } = {};
                const content = gp().render();
                const section = h(
                    'section',
                    {
                        'data-panel-id': () => gp().id,
                        class: () => cx('section', gp().fills && 'fills'),
                        role: () => (gp().dialog ? 'dialog' : undefined),
                        'aria-label': () =>
                            gp().dialog ? gp().title : undefined,
                    },
                    h(
                        'div',
                        {
                            class: () =>
                                cx(
                                    'header',
                                    opts.closeAlign?.() === 'start' &&
                                        'close-start',
                                ),
                        },
                        show(
                            () => gp().iconDescriptor,
                            (d) =>
                                h('span', 'icon', pluginIcon(d, { size: 18 })),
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

                if (mounted) {
                    const s = opts.side?.() ?? 'right';
                    if (!rm.current && typeof slot.animate === 'function') {
                        const dx = s === 'left' ? -32 : s === 'right' ? 32 : 0;
                        slot.animate(
                            [
                                {
                                    opacity: 0,
                                    transform: `translate(${dx}px,${s === 'bottom' ? 32 : 0}px)`,
                                },
                                { opacity: 1, transform: 'none' },
                            ],
                            {
                                duration: 200,
                                easing: 'cubic-bezier(0.22,1,0.36,1)',
                            },
                        );
                    }
                    queueMicrotask(() =>
                        section.scrollIntoView?.({
                            behavior: rm.current ? 'auto' : 'smooth',
                            block: 'nearest',
                        }),
                    );
                }

                return slot;
            },
        ),
    );
}
