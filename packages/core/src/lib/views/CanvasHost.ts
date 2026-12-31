import { cx, h, list, show } from '../dom.js';
import { effect, untrack } from '../reactive.js';
import { createCanvasRenderer } from '../renderer/canvasRenderer.js';
import { getMessages } from '../state/i18n.js';
import type { ViewerState } from '../state/viewer.js';

export function CanvasHost(opts: {
    refitSignal: () => string | null;
    viewerState: ViewerState;
    dockedChrome?: () => string;
}): HTMLElement {
    const vs = opts.viewerState;
    const m = getMessages();
    const r = createCanvasRenderer({
        viewerState: vs,
        messages: m,
        getRefitSignal: opts.refitSignal,
    });
    const hd = r.handlers;

    const surface = h('canvas', {
        class: 'renderer-surface',
        'data-testid': 'canvas-renderer-surface',
        onpointerdown: hd.pointerdown,
        onpointermove: hd.pointermove,
        onpointerup: hd.pointerup,
        onpointercancel: hd.pointercancel,
        onlostpointercapture: hd.pointercancel,
    });

    const root = h(
        'div',
        {
            class: () =>
                cx(
                    'renderer-root',
                    !vs.config.transparentBackground && 'has-bg',
                ),
            'data-testid': 'canvas-renderer-root',
            tabIndex: 0,
            role: 'application',
            'aria-label': () => m.canvas_surface_label(),
            onkeydown: hd.keydown,
            onkeyup: hd.keyup,
            onblur: hd.blur,
        },
        surface,
        show(
            () => r.placeholders.length > 0,
            () =>
                h(
                    'div',
                    { class: 'placeholder-layer', role: 'document' },
                    list(
                        () => r.placeholders,
                        (p) => p.canvasId,
                        (gp) => {
                            const fail = () => gp().kind !== 'unsupported';
                            return h(
                                'div',
                                {
                                    class: () =>
                                        cx(
                                            fail()
                                                ? 'canvas-error'
                                                : 'canvas-unsupported',
                                            gp().kind === 'auth' &&
                                                'canvas-error-auth',
                                        ),
                                    'data-testid': () =>
                                        fail()
                                            ? 'canvas-error-placeholder'
                                            : 'canvas-unsupported-placeholder',
                                    'data-canvas-id': () => gp().canvasId,
                                    'data-error-kind': () =>
                                        fail() ? gp().kind : undefined,
                                    role: 'img',
                                    'aria-label': () =>
                                        r.placeholderLabel(gp().kind),
                                    style: () => {
                                        const p = gp();
                                        return `left:${p.left}px;top:${p.top}px;width:${p.width}px;height:${p.height}px`;
                                    },
                                },
                                show(
                                    () => gp().labelled,
                                    () =>
                                        h(
                                            'span',
                                            {
                                                class: 'canvas-placeholder-text',
                                                'data-testid': () =>
                                                    fail()
                                                        ? 'canvas-error-label'
                                                        : 'canvas-unsupported-label',
                                                'aria-hidden': 'true',
                                                style: () => {
                                                    const p = gp();
                                                    return `left:${p.labelLeft - p.left}px;top:${p.labelTop - p.top}px;width:${p.labelWidth}px;height:${p.labelHeight}px`;
                                                },
                                            },
                                            () => r.placeholderLabel(gp().kind),
                                        ),
                                ),
                            );
                        },
                    ),
                ),
        ),
    );

    effect(() => untrack(() => r.mount(root, surface)));
    effect(() => {
        void opts.refitSignal();
        void r.paintedGeometry;
        r.refitForCurrentWorld();
    });

    let docked = '';
    effect(() => {
        const d = opts.dockedChrome?.() ?? '';
        if (d !== docked) {
            docked = d;
            r.compensateForDockedChrome();
        }
    });
    effect(() => {
        void r.loadedGeneration;
        void vs.paintLayerRevision;
        void vs.imageFetch;
        void vs.claimedCanvases.keys();
        r.requestFrame();
    });

    return root;
}
