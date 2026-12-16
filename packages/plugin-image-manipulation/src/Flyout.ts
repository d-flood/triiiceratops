import { reactiveLocale } from '@triiiceratops/plugin-kit';
import type {
    IconDescriptor,
    PluginLocaleService,
} from '@triiiceratops/plugin-sdk';
import { cx, h, pluginIcon, uiRange } from 'triiiceratops/ui';

import type { FilterController } from './filterController';
import { GLYPHS } from './icons';
import type { ImageFilters } from './types';

const SLIDERS = [
    {
        key: 'brightness',
        glyph: GLYPHS.brightness,
        label: 'image_filters_brightness',
    },
    {
        key: 'contrast',
        glyph: GLYPHS.contrast,
        label: 'image_filters_contrast',
    },
    {
        key: 'saturation',
        glyph: GLYPHS.saturation,
        label: 'image_filters_saturation',
    },
] as const satisfies ReadonlyArray<{
    key: keyof ImageFilters;
    glyph: IconDescriptor;
    label: string;
}>;

export function Flyout(
    controller: FilterController,
    locale: PluginLocaleService,
): Node {
    const { t } = reactiveLocale(locale);

    const action = (opts: {
        tip: string;
        action: string;
        glyph: IconDescriptor;
        onclick: () => void;
        class?: string;
        pressed?: () => boolean;
        disabled?: () => boolean;
        keyshortcuts?: string;
    }) =>
        h(
            'div',
            'tri-im-cell',
            h(
                'span',
                { class: 'tooltip', 'data-tip': () => t(opts.tip) },
                h(
                    'button',
                    {
                        type: 'button',
                        class: () =>
                            cx(
                                'tri-im-act',
                                opts.class,
                                opts.pressed?.() && 'tri-im-on',
                            ),
                        'data-tri-im-action': opts.action,
                        'aria-pressed': opts.pressed
                            ? () => String(opts.pressed!())
                            : undefined,
                        'aria-label': () => t(opts.tip),
                        'aria-keyshortcuts': opts.keyshortcuts,
                        disabled: opts.disabled,
                        onclick: opts.onclick,
                    },
                    pluginIcon(opts.glyph),
                ),
            ),
        );

    return h(
        'div',
        {
            class: 'tri-im-cluster',
            role: 'group',
            'aria-label': () => t('image_adjustments_title'),
        },
        h(
            'div',
            'tri-im-sliders',
            SLIDERS.map((slider) =>
                h(
                    'div',
                    'tri-im-cell',
                    h(
                        'div',
                        'tri-im-vwrap',
                        uiRange({
                            class: 'tri-im-vrange',
                            min: 0,
                            max: 200,
                            size: 'xs',
                            'data-tri-im-slider': slider.key,
                            value: () => controller.filters[slider.key],
                            'aria-label': () => t(slider.label),
                            title: () =>
                                `${t(slider.label)}: ${controller.filters[slider.key]}%`,
                            onInput: (value) =>
                                controller.set(slider.key, value),
                        }),
                    ),
                ),
            ),
        ),
        h(
            'div',
            'tri-im-base',
            h(
                'div',
                'tri-im-labels',
                SLIDERS.map((slider) =>
                    h(
                        'div',
                        'tri-im-cell tri-im-cap',
                        pluginIcon(slider.glyph),
                        h(
                            'span',
                            'tri-im-val',
                            () => `${controller.filters[slider.key]}%`,
                        ),
                    ),
                ),
            ),
            h(
                'div',
                'tri-im-actions',
                action({
                    tip: 'image_filters_rotate_left',
                    action: 'rotate-left',
                    glyph: GLYPHS.rotate,
                    class: 'tri-im-ccw',
                    keyshortcuts: 'Shift+R',
                    onclick: () => controller.rotate(-1),
                }),
                h(
                    'div',
                    'tri-im-cell',
                    h(
                        'span',
                        {
                            class: 'tri-im-val',
                            'data-tri-im-rotation': true,
                            role: 'status',
                        },
                        () => `${controller.rotation}°`,
                    ),
                ),
                action({
                    tip: 'image_filters_rotate_right',
                    action: 'rotate-right',
                    glyph: GLYPHS.rotate,
                    keyshortcuts: 'R',
                    onclick: () => controller.rotate(1),
                }),
            ),
            h(
                'div',
                'tri-im-actions',
                action({
                    tip: 'image_filters_invert',
                    action: 'invert',
                    glyph: GLYPHS.invert,
                    pressed: () => controller.filters.invert,
                    onclick: () =>
                        controller.set('invert', !controller.filters.invert),
                }),
                action({
                    tip: 'image_filters_grayscale',
                    action: 'grayscale',
                    glyph: GLYPHS.grayscale,
                    pressed: () => controller.filters.grayscale,
                    onclick: () =>
                        controller.set(
                            'grayscale',
                            !controller.filters.grayscale,
                        ),
                }),
                action({
                    tip: 'image_filters_reset',
                    action: 'reset',
                    glyph: GLYPHS.reset,
                    class: 'tri-im-reset',
                    disabled: () => controller.isDefault,
                    onclick: () => controller.reset(),
                }),
            ),
        ),
    );
}
