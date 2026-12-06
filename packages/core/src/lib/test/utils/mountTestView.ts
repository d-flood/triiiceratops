import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mountView } from '../../dom';
import {
    flushSync,
    setCtx,
    signal,
    withContext,
    type Signal,
} from '../../reactive';
import {
    createHostCatalogs,
    language,
    provideActiveLocale,
} from '../../state/i18n.svelte';
import { provideReducedMotion } from '../../state/reducedMotion';
import { VIEWER_STATE_KEY, type ViewerState } from '../../state/viewer.svelte';
import { createFocusMemory, FOCUS_MEMORY_KEY } from '../../utils/focusMemory';
import { Viewer, type ViewerProps } from '../../views/Viewer';

let cachedComponentsCss: string | null = null;
function ensureTestStyles() {
    if (
        typeof document !== 'undefined' &&
        !document.head.querySelector('style[data-tri-test-styles]')
    ) {
        cachedComponentsCss ??= readFileSync(
            resolve(__dirname, '../../../styles/components.css'),
            'utf8',
        );
        const style = document.createElement('style');
        style.setAttribute('data-tri-test-styles', '');
        style.textContent = cachedComponentsCss;
        document.head.appendChild(style);
    }
}

export function mountTestView(
    target: HTMLElement,
    viewerState: ViewerState,
    render: () => Node,
    options: { reducedMotion?: boolean } = {},
): () => void {
    ensureTestStyles();
    const unmount = mountView(target, () =>
        withContext(() => {
            setCtx(VIEWER_STATE_KEY, viewerState);
            setCtx(FOCUS_MEMORY_KEY, createFocusMemory());
            provideReducedMotion({
                get current() {
                    return options.reducedMotion ?? false;
                },
            });
            const hostCatalogs = createHostCatalogs(() => ({}));
            provideActiveLocale({
                get current() {
                    return viewerState.activeLocale || language.current;
                },
                host: hostCatalogs,
            });
            return render();
        }),
    );
    flushSync();
    return () => {
        unmount();
        flushSync();
    };
}

export function reactiveProps<T extends Record<string, any>>(initial: T): T {
    const signals = new Map<string | symbol, Signal<any>>();
    const deepVer = signal(0);
    const wrapDeep = <O extends object>(obj: O): O =>
        new Proxy(obj, {
            get(t, k, r) {
                deepVer.get();
                const v = Reflect.get(t, k, r);
                return v &&
                    typeof v === 'object' &&
                    Object.getPrototypeOf(v) === Object.prototype
                    ? wrapDeep(v)
                    : v;
            },
            set(t, k, v, r) {
                const ok = Reflect.set(t, k, v, r);
                deepVer.set(deepVer.peek() + 1);
                return ok;
            },
            deleteProperty(t, k) {
                const ok = Reflect.deleteProperty(t, k);
                deepVer.set(deepVer.peek() + 1);
                return ok;
            },
        });
    const getSig = (key: string | symbol): Signal<any> => {
        let s = signals.get(key);
        if (!s) {
            s = signal(initial[key as keyof T]);
            signals.set(key, s);
        }
        return s;
    };
    for (const key of Object.keys(initial)) {
        signals.set(key, signal(initial[key]));
    }
    return new Proxy(initial, {
        get(_target, prop) {
            deepVer.get();
            const v = getSig(prop).get();
            return v &&
                typeof v === 'object' &&
                Object.getPrototypeOf(v) === Object.prototype
                ? wrapDeep(v)
                : v;
        },
        set(_target, prop, value) {
            getSig(prop).set(value);
            return true;
        },
        has(_target, prop) {
            return signals.has(prop) || prop in initial;
        },
        ownKeys() {
            return Array.from(signals.keys());
        },
        getOwnPropertyDescriptor(_target, prop) {
            if (!signals.has(prop)) return undefined;
            return { enumerable: true, configurable: true };
        },
    });
}

export type TestViewerProps = {
    -readonly [K in keyof ViewerProps]: ViewerProps[K];
} & {
    viewerState?: ViewerState;
};

export function mountViewerView(
    target: HTMLElement,
    props: TestViewerProps = reactiveProps({}),
): { unmount: () => void; props: TestViewerProps } {
    ensureTestStyles();
    const unmount = mountView(target, () =>
        Viewer(props, (vs) => {
            props.viewerState = vs;
        }),
    );
    flushSync();
    return {
        props,
        unmount: () => {
            unmount();
            flushSync();
        },
    };
}

export function mountViewer(
    _component: unknown,
    options: { target: HTMLElement; props?: TestViewerProps },
): { unmount: () => void } {
    const props = options.props ?? reactiveProps({});
    return mountViewerView(options.target, props);
}

export async function unmountViewer(app: {
    unmount: () => void;
}): Promise<void> {
    app.unmount();
}

export async function tick(): Promise<void> {
    flushSync();
    await Promise.resolve();
}

export { flushSync };
