import {
    attachAction,
    cx,
    h,
    icon,
    list,
    sanitizedHtml,
    show,
    uiButton,
} from '../dom.js';
import { computed, effect, getCtx, signal } from '../reactive.js';
import { getMessages } from '../state/i18n.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { dismissible } from '../utils/dismissible.js';
import {
    hasDescriptiveDetail,
    normalizeDescriptiveMetadata,
} from '../utils/metadataNormalization.js';

export function CanvasInfoPopover(opts: {
    tooltipPlacement: () => string;
    tooltipEdgeClass?: () => string;
}): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const m = getMessages();

    const desc = computed(() =>
        normalizeDescriptiveMetadata(
            vs.canvases[vs.currentCanvasIndex],
            vs.activeLocale,
        ),
    );
    const invoker = signal<HTMLButtonElement | null>(null);
    let byReader = false;
    const dismissal: { dismiss?: () => void } = {};

    return show(
        () =>
            hasDescriptiveDetail(desc.get()) &&
            vs.config.information?.showButton !== false,
        () =>
            h(
                'div',
                'canvas-info-wrap',
                uiButton(
                    {
                        circle: true,
                        size: 'xs',
                        ghost: true,
                        class: () =>
                            cx(
                                'trigger tooltip',
                                opts.tooltipPlacement(),
                                opts.tooltipEdgeClass?.(),
                            ),
                        'data-tip': m.canvas_info_tooltip,
                        'aria-label': m.canvas_info_tooltip,
                        onclick: () => {
                            byReader = !vs.showCanvasInfo;
                            vs.toggleCanvasInfo();
                        },
                        ref: (el: HTMLButtonElement) => invoker.set(el),
                    },
                    icon('Info', { size: 14, weight: 'bold' }),
                ),
                show(
                    () => vs.showCanvasInfo,
                    () => {
                        const pop = h(
                            'div',
                            {
                                class: 'popover',
                                role: 'dialog',
                                'aria-label': m.canvas_info,
                                tabIndex: -1,
                            },
                            h(
                                'div',
                                'scroll',
                                h(
                                    'div',
                                    'head',
                                    h('h4', 'title', m.canvas_info),
                                    uiButton(
                                        {
                                            size: 'xs',
                                            circle: true,
                                            ghost: true,
                                            class: 'close',
                                            onclick: () =>
                                                dismissal.dismiss?.(),
                                            'aria-label': m.close,
                                        },
                                        icon('X', { size: 14 }),
                                    ),
                                ),
                                show(
                                    () => desc.get().title,
                                    (l) => h('p', 'canvas-label', l),
                                ),
                                show(
                                    () => desc.get().summary,
                                    (s) =>
                                        sanitizedHtml({
                                            html: s,
                                            class: 'viewer-html summary',
                                        }),
                                ),
                                show(
                                    () => desc.get().metadata.length > 0,
                                    () =>
                                        h('dl', 'metadata', () =>
                                            desc
                                                .get()
                                                .metadata.flatMap((it) => [
                                                    h(
                                                        'dt',
                                                        'meta-label',
                                                        it.label,
                                                    ),
                                                    sanitizedHtml({
                                                        tag: 'dd',
                                                        html: it.value,
                                                        class: 'viewer-html meta-value',
                                                    }),
                                                ]),
                                        ),
                                ),
                                show(
                                    () => desc.get().rendering.length > 0,
                                    () =>
                                        h(
                                            'div',
                                            'rendering',
                                            h('span', 'rendering-title', () =>
                                                m.rendering(),
                                            ),
                                            list(
                                                () => desc.get().rendering,
                                                (r) => r.id,
                                                (gr) =>
                                                    h(
                                                        'a',
                                                        {
                                                            href: () => gr().id,
                                                            target: '_blank',
                                                            rel: 'noreferrer',
                                                            class: 'rendering-link',
                                                        },
                                                        () => gr().label,
                                                    ),
                                            ),
                                        ),
                                ),
                            ),
                        );

                        attachAction(pop, dismissible, () => ({
                            onDismiss: () => {
                                if (vs.showCanvasInfo) vs.toggleCanvasInfo();
                            },
                            controls: dismissal,
                            invoker: invoker.get(),
                            within: [invoker.get()],
                            focusOnMount: byReader,
                        }));

                        effect(() => {
                            const trig = invoker.get();
                            const root = pop.closest('.viewer-root');
                            if (!trig || !root) return;
                            const place = () => {
                                const b = root.getBoundingClientRect();
                                pop.style.maxWidth = `${Math.max(0, b.width - 16)}px`;
                                const w = pop.offsetWidth;
                                const a = trig.getBoundingClientRect();
                                const c = a.left + a.width / 2 - w / 2;
                                const mn = b.left + 8;
                                const cl = Math.min(
                                    Math.max(c, mn),
                                    Math.max(mn, b.right - 8 - w),
                                );
                                pop.style.setProperty(
                                    '--info-shift',
                                    `${cl - c}px`,
                                );
                            };
                            place();
                            const ro = new ResizeObserver(place);
                            ro.observe(root);
                            return () => ro.disconnect();
                        });

                        return pop;
                    },
                ),
            ),
    );
}
