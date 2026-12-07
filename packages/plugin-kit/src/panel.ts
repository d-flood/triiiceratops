import { h, show, type Props } from 'triiiceratops/ui';

import css from './panel.css?raw';

export const PANEL_STYLES = { STYLES: css, STYLE_ID: 'kit-panel' } as const;

/** A labelled control; `control` must carry the same `id`. */
export function panelField(
    id: string,
    label: () => string,
    control: Node,
): HTMLElement {
    return h(
        'div',
        'tri-kit-field',
        h('label', { class: 'tri-kit-label', for: id }, h('span', null, label)),
        control,
    );
}

/** An alert shown only while `message` is non-empty. */
export function panelAlert(
    message: () => string | null | undefined,
    variant?: 'info' | 'success' | 'error',
    attrs?: Props,
): Node {
    return show(message, (text) =>
        h(
            'div',
            {
                ...attrs,
                class: variant
                    ? `tri-kit-alert is-${variant}`
                    : 'tri-kit-alert',
            },
            h('span', null, text),
        ),
    );
}
