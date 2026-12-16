import styles from '../../app.css?inline';
import { h, mountView } from '../dom.js';
import {
    computed,
    flushSync,
    setReadHook,
    signal,
    syncEffect,
    type Computed,
    type Signal,
} from '../reactive.js';
import { logger } from '../logging/logger.js';
import {
    cspNonceMeta,
    discoverNonce,
    supportsConstructable,
} from '../plugin/styleService.js';
import type { ViewerState } from '../state/viewer.js';
import { isBuiltInTheme } from '../theme/themeManager.js';
import type { BuiltInTheme, ThemeConfig } from '../theme/types.js';
import type { SearchProvider, ViewerConfig } from '../types/config.js';
import type { LocaleCatalog } from '../types/plugin.js';
import {
    VIEWER_READ_HOOK,
    VIEWER_STATE_AVAILABLE_EVENT,
} from '../types/viewerElement.js';
import type { CanvasRegion } from '../utils/contentState.js';
import { parseJsonProp } from '../utils/jsonProp.js';
import { Viewer, type ViewerProps } from './Viewer.js';

const css = `${styles}.te-root{width:100%;height:100%}`;
const sheets = new WeakMap<Document, CSSStyleSheet>();

// Swap styles in place: re-running this module would redefine the element.
if (import.meta.hot) {
    import.meta.hot.accept('../../app.css?inline', (mod) => {
        if (!mod) return;
        sheets
            .get(document)
            ?.replaceSync(mod.default + css.slice(styles.length));
    });
}

function adoptSheet(root: ShadowRoot): void {
    const doc = root.ownerDocument;
    const view = doc.defaultView;
    if (!view) return;
    let sheet = sheets.get(doc);
    if (!sheet) {
        sheet = new view.CSSStyleSheet();
        sheet.replaceSync(css);
        sheets.set(doc, sheet);
    }
    if (!root.adoptedStyleSheets.includes(sheet)) {
        root.adoptedStyleSheets = [sheet, ...root.adoptedStyleSheets];
    }
}

export type ElementProp = {
    attribute: string;
    type: 'String' | 'Boolean' | 'Object';
    reflect: boolean;
};

export const ELEMENT_PROPS: Record<string, ElementProp> = {
    manifestId: { attribute: 'manifest-id', type: 'String', reflect: true },
    manifestJson: {
        attribute: 'manifest-json',
        type: 'Object',
        reflect: false,
    },
    canvasId: { attribute: 'canvas-id', type: 'String', reflect: true },
    theme: { attribute: 'theme', type: 'String', reflect: true },
    contentState: {
        attribute: 'content-state',
        type: 'String',
        reflect: false,
    },
    readContentStateFromUrl: {
        attribute: 'read-content-state-from-url',
        type: 'Boolean',
        reflect: false,
    },
    writeContentStateToUrl: {
        attribute: 'write-content-state-to-url',
        type: 'Boolean',
        reflect: false,
    },
    contentStateUrlParam: {
        attribute: 'content-state-url-param',
        type: 'String',
        reflect: false,
    },
    acceptDroppedContentState: {
        attribute: 'accept-dropped-content-state',
        type: 'Boolean',
        reflect: false,
    },
    themeConfig: { attribute: 'theme-config', type: 'String', reflect: false },
    config: { attribute: 'config', type: 'String', reflect: false },
    initialCanvasRegion: {
        attribute: 'initial-canvas-region',
        type: 'String',
        reflect: false,
    },
    messages: { attribute: 'messages', type: 'String', reflect: false },
    loadMessages: { attribute: 'loadmessages', type: 'String', reflect: false },
    searchProvider: {
        attribute: 'searchprovider',
        type: 'String',
        reflect: false,
    },
    plugins: { attribute: 'plugins', type: 'String', reflect: false },
    onpluginerror: {
        attribute: 'onpluginerror',
        type: 'String',
        reflect: false,
    },
    onviewererror: {
        attribute: 'onviewererror',
        type: 'String',
        reflect: false,
    },
};

const PROP_BY_ATTR: Record<string, string> = Object.fromEntries(
    Object.entries(ELEMENT_PROPS).map(([k, p]) => [p.attribute, k]),
);

const withDefault = (k: string, v: unknown): unknown => {
    if (v !== undefined) return v;
    if (k === 'manifestId' || k === 'canvasId' || k === 'contentState')
        return '';
    if (ELEMENT_PROPS[k]?.type === 'Boolean') return false;
    return k === 'plugins' ? [] : v;
};

const toProp = (k: string, v: string | null): unknown => {
    const t = ELEMENT_PROPS[k]?.type;
    return t === 'Boolean'
        ? v != null
        : t === 'Object'
          ? v && JSON.parse(v)
          : v;
};

function parseJson<T>(
    raw: unknown,
    label: string,
    requireObj = true,
): T | undefined {
    if (!raw) return undefined;
    if (typeof raw !== 'string') return raw as T;
    const p = parseJsonProp<T | undefined>(raw, {
        fallback: undefined,
        label,
        onError: logger.warn,
    });
    return !requireObj || (p && typeof p === 'object') ? p : undefined;
}

export class ViewerElement extends HTMLElement {
    static get observedAttributes(): string[] {
        return Object.keys(PROP_BY_ATTR);
    }

    static {
        for (const k in ELEMENT_PROPS) {
            Object.defineProperty(this.prototype, k, {
                get(this: ViewerElement) {
                    const s = this.#sigs[k];
                    return s ? s.get() : this.#props[k];
                },
                set(this: ViewerElement, v: unknown) {
                    if (
                        ELEMENT_PROPS[k].type === 'Boolean' &&
                        typeof v !== 'boolean'
                    ) {
                        v = v != null;
                    }
                    this.#props[k] = v;
                    const s = this.#sigs[k];
                    if (s) {
                        s.set(withDefault(k, v));
                        flushSync();
                    }
                },
            });
        }
    }

    #props: Record<string, unknown> = {};
    #sigs: Record<string, Signal<unknown>> = {};
    #state?: ViewerState;
    #unmount?: () => void;
    #connected = false;
    #reflecting = false;
    #style?: HTMLStyleElement;

    constructor() {
        super();
        const root = this.attachShadow({ mode: 'open' });
        const doc = this.ownerDocument;
        const meta = cspNonceMeta(doc);
        if (meta || !supportsConstructable(root)) {
            this.#style = doc.createElement('style');
            const nonce = discoverNonce(doc, meta);
            if (nonce) this.#style.nonce = nonce;
            this.#style.textContent = css;
            root.append(this.#style);
        } else {
            adoptSheet(root);
        }
    }

    adoptedCallback(): void {
        if (!this.#style) adoptSheet(this.shadowRoot!);
    }

    get viewerState(): ViewerState | undefined {
        return this.#state;
    }

    async connectedCallback(): Promise<void> {
        this.#connected = true;
        if (this.#unmount) return;
        await Promise.resolve();
        if (!this.#connected || this.#unmount) return;

        for (const { name, value } of this.attributes) {
            const k = PROP_BY_ATTR[name] ?? name;
            if (!(k in this.#props)) this.#props[k] = toProp(k, value);
        }
        const sigs: Record<string, Signal<unknown>> = {};
        const checkFn = <T>(k: string, empty: T): T => {
            const v = sigs[k].get();
            if (v == null) return empty;
            if (typeof v !== 'function') {
                logger.warn(`${k} is not a function; ignored`);
                return empty;
            }
            return v as T;
        };

        const derived: Record<string, Computed<unknown>> = {
            manifestJson: computed(() =>
                parseJson<Record<string, any>>(
                    sigs.manifestJson.get(),
                    'manifest-json',
                ),
            ),
            theme: computed((): BuiltInTheme | undefined => {
                const t = sigs.theme.get() as string | undefined;
                if (!t) return undefined;
                if (isBuiltInTheme(t)) return t;
                logger.warn(`bad theme ${t}; inherited`);
                return undefined;
            }),
            themeConfig: computed(() =>
                parseJson<ThemeConfig>(sigs.themeConfig.get(), 'theme-config'),
            ),
            config: computed((): ViewerConfig | undefined => {
                const base = parseJson<ViewerConfig>(
                    sigs.config.get(),
                    'config',
                    false,
                );
                const msgs = parseJson<LocaleCatalog>(
                    sigs.messages.get(),
                    'messages',
                );
                const loader = checkFn<ViewerConfig['loadMessages']>(
                    'loadMessages',
                    undefined,
                );
                return !msgs && !loader
                    ? base
                    : {
                          ...base,
                          ...(msgs ? { messages: msgs } : {}),
                          ...(loader ? { loadMessages: loader } : {}),
                      };
            }),
            initialCanvasRegion: computed(
                () =>
                    parseJson<CanvasRegion>(
                        sigs.initialCanvasRegion.get(),
                        'initial-canvas-region',
                        false,
                    ) ?? null,
            ),
            searchProvider: computed(() =>
                checkFn<SearchProvider | null>('searchProvider', null),
            ),
        };

        const own = this as unknown as Record<string, unknown>;
        const viewerProps: Record<string, unknown> = {};
        for (const k in ELEMENT_PROPS) {
            if (!(k in this.#props) && own[k] !== undefined) {
                this.#props[k] = own[k];
                delete own[k];
            }
            const sig = (sigs[k] = signal(withDefault(k, this.#props[k])));
            const c = derived[k];
            const isBool = ELEMENT_PROPS[k].type === 'Boolean';
            Object.defineProperty(viewerProps, k, {
                get: () =>
                    c ? c.get() : isBool ? Boolean(sig.get()) : sig.get(),
            });
        }
        this.#sigs = sigs;

        this.#unmount = mountView(this.shadowRoot!, () => {
            const hostEl = h(
                'div',
                'te-root',
                Viewer(viewerProps as ViewerProps, (s) => (this.#state = s)),
            );

            const st = this.#state;
            if (st) {
                st.setEventTarget(hostEl);
                queueMicrotask(() => {
                    hostEl.dispatchEvent(
                        new CustomEvent(VIEWER_STATE_AVAILABLE_EVENT, {
                            detail: st,
                            bubbles: true,
                            composed: true,
                        }),
                    );
                });
            }

            syncEffect(() => {
                this.#reflecting = true;
                for (const k in ELEMENT_PROPS) {
                    const { attribute, reflect } = ELEMENT_PROPS[k];
                    if (!reflect) continue;
                    const v = (this.#props[k] = sigs[k].get());
                    if (v == null) this.removeAttribute(attribute);
                    else this.setAttribute(attribute, v as string);
                }
                this.#reflecting = false;
            });

            return hostEl;
        });
        flushSync();
    }

    attributeChangedCallback(
        name: string,
        _prev: string | null,
        value: string | null,
    ): void {
        if (this.#reflecting) return;
        const k = PROP_BY_ATTR[name] ?? name;
        this.#props[k] = toProp(k, value);
        this.#sigs[k]?.set(withDefault(k, this.#props[k]));
    }

    disconnectedCallback(): void {
        this.#connected = false;
        void Promise.resolve().then(() => {
            if (!this.#connected && this.#unmount) {
                this.#unmount();
                this.#unmount = undefined;
                this.#sigs = {};
                this.#state = undefined;
            }
        });
    }
}

Object.defineProperty(ViewerElement, VIEWER_READ_HOOK, { value: setReadHook });
