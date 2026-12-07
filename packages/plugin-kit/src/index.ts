import type {
    PluginContext,
    PluginLocaleService,
    PluginView,
    Selector,
} from '@triiiceratops/plugin-sdk';
import { mountView, onCleanup, signal, type Child } from 'triiiceratops/ui';

export type TFn = (
    key: string,
    params?: Record<string, string | number>,
) => string;

/** Mirrors a selector into a reactive getter, unsubscribing when the enclosing view unmounts. */
export function fromSelector<T>(selector: Selector<T>): () => T {
    const value = signal(selector.get());
    onCleanup(selector.subscribe((next) => value.set(next)));
    return () => value.get();
}

/** `t` and the active locale, re-rendering their readers when the viewer's locale changes. */
export function reactiveLocale(locale: PluginLocaleService): {
    t: TFn;
    current: () => string;
} {
    const tick = signal(0);
    onCleanup(locale.subscribe(() => tick.set(tick.peek() + 1)));
    return {
        t: (key, params) => {
            tick.get();
            return locale.t(key, params);
        },
        current: () => {
            tick.get();
            return locale.current;
        },
    };
}

/** A view that installs its stylesheets and renders `render(context)` for each mount. */
export function pluginView(
    render: (context: PluginContext) => Child,
    ...styles: { readonly STYLES: string; readonly STYLE_ID: string }[]
): PluginView {
    return {
        mount(container, context) {
            const releases = styles.map((sheet) =>
                context.styles.install(sheet.STYLES, sheet.STYLE_ID),
            );
            const unmount = mountView(container, () => render(context));
            return () => {
                unmount();
                for (const release of releases) release();
            };
        },
    };
}

export { panelAlert, panelField, PANEL_STYLES } from './panel';
