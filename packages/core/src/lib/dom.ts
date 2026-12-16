/**
 * Compact reactive DOM builder & core UI primitives.
 */

import { icons, type IconName, type IconWeight } from './generated/icons.js';
import {
    captureContext,
    computed,
    effect,
    effectRoot,
    onCleanup,
    runWithContext,
    signal,
    syncEffect,
    untrack,
    type Signal,
} from './reactive.js';
import { renderIiifRichText } from './utils/sanitizeHtml.js';
import type { IconDescriptor, PluginMountThunk } from './types/plugin.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export type MaybeFn<T> = T | (() => T);
export type Child =
    | Node
    | string
    | number
    | boolean
    | null
    | undefined
    | Child[]
    | (() => Child);

export interface Props {
    class?: MaybeFn<string | false | null | undefined>;
    style?: MaybeFn<string | false | null | undefined>;
    ref?(el: Element): void;
    [key: string]: unknown;
}

const PROP_KEYS = new Set([
    'value',
    'checked',
    'selected',
    'selectedIndex',
    'disabled',
    'readOnly',
    'multiple',
    'indeterminate',
    'muted',
    'hidden',
    'inert',
    'tabIndex',
    'textContent',
]);

const resolve = <T>(v: MaybeFn<T>): T =>
    typeof v === 'function' ? (v as () => T)() : v;

function applyProp(node: Element, key: string, val: unknown): void {
    if (key === 'class') {
        const cls = val ? String(val).trim() : '';
        if (node instanceof SVGElement) {
            if (cls) node.setAttribute('class', cls);
            else node.removeAttribute('class');
        } else {
            (node as HTMLElement).className = cls;
        }
        return;
    }
    if (key === 'style') {
        if (val) node.setAttribute('style', String(val));
        else node.removeAttribute('style');
        return;
    }
    if (PROP_KEYS.has(key) && !(node instanceof SVGElement)) {
        const el = node as any;
        if (key === 'value' && el[key] === (val ?? '')) return;
        el[key] = val ?? (key === 'value' ? '' : false);
        return;
    }
    if (val === false || val == null) node.removeAttribute(key);
    else node.setAttribute(key, val === true ? '' : String(val));
}

function createRegion() {
    const anchor = document.createComment('');
    const frag = document.createDocumentFragment();
    frag.appendChild(anchor);
    const ctx = captureContext();
    let nodes: Node[] = [];
    let dispose: (() => void) | null = null;

    const clear = () => {
        dispose?.();
        dispose = null;
        for (const n of nodes) n.parentNode?.removeChild(n);
        nodes = [];
    };

    const set = (build: () => Child) => {
        clear();
        const built = document.createDocumentFragment();
        dispose = effectRoot(() =>
            runWithContext(ctx, () => appendChild(built, build())),
        );
        nodes = [...built.childNodes];
        anchor.parentNode?.insertBefore(built, anchor);
    };

    onCleanup(clear);
    return { anchor, frag, clear, set };
}

function appendChild(parent: Node, child: Child): void {
    if (child == null || typeof child === 'boolean') return;
    if (Array.isArray(child)) {
        for (const c of child) appendChild(parent, c);
        return;
    }
    if (child instanceof Node) {
        parent.appendChild(child);
        return;
    }
    if (typeof child === 'function') {
        const doc = parent.ownerDocument ?? document;
        const ctx = captureContext();
        let text: Text | null = null;
        let region: ReturnType<typeof createRegion> | null = null;

        syncEffect(() => {
            const val = runWithContext(ctx, child);
            const empty = val == null || typeof val === 'boolean';
            if (
                !region &&
                (empty || typeof val === 'string' || typeof val === 'number')
            ) {
                const str = empty ? '' : String(val);
                if (!text) {
                    text = doc.createTextNode(str);
                    parent.appendChild(text);
                } else if (text.data !== str) {
                    text.data = str;
                }
                return;
            }
            if (!region) {
                region = createRegion();
                if (text) {
                    text.replaceWith(region.anchor);
                    text = null;
                } else {
                    parent.appendChild(region.anchor);
                }
            }
            if (empty) region.clear();
            else region.set(() => val);
        });
        return;
    }
    parent.appendChild(
        (parent.ownerDocument ?? document).createTextNode(String(child)),
    );
}

function create(
    ns: string | null,
    tag: string,
    props?: Props | string | null,
    ...children: Child[]
): any {
    const node = ns
        ? document.createElementNS(ns, tag)
        : document.createElement(tag);
    if (typeof props === 'string') {
        applyProp(node, 'class', props);
    } else if (props) {
        for (const key in props) {
            const val = props[key];
            if (val === undefined) continue;
            if (key === 'ref') (val as (el: Element) => void)(node);
            else if (key.startsWith('on') && typeof val === 'function')
                node.addEventListener(
                    key.slice(2).toLowerCase(),
                    val as EventListener,
                );
            else if (typeof val === 'function') {
                let prev: unknown = applyProp;
                syncEffect(() => {
                    const next = (val as () => unknown)();
                    // Same-value writes still invalidate style/layout (SVG resources especially).
                    if (Object.is(next, prev)) return;
                    prev = next;
                    applyProp(node, key, next);
                });
            } else applyProp(node, key, val);
        }
    }
    for (const c of children) appendChild(node, c);
    return node;
}

export function h<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    props?: Props | string | null,
    ...children: Child[]
): HTMLElementTagNameMap[K];
export function h(
    tag: string,
    props?: Props | string | null,
    ...children: Child[]
): HTMLElement;
export function h(
    tag: string,
    props?: Props | string | null,
    ...children: Child[]
): HTMLElement {
    return create(null, tag, props, ...children);
}

export const svg = (
    tag: string,
    props?: Props | string | null,
    ...children: Child[]
): SVGElement => create(SVG_NS, tag, props, ...children);

export function show<T>(
    when: () => T,
    render: (value: () => NonNullable<T>) => Child,
    fallback?: () => Child,
): Node {
    const region = createRegion();
    let mounted: boolean | null = null;
    const valSig = signal<NonNullable<T>>(
        undefined as unknown as NonNullable<T>,
    );

    syncEffect(() => {
        const val = when();
        const truthy = Boolean(val);
        if (truthy) valSig.set(val as NonNullable<T>);
        if (truthy === mounted) return;
        mounted = truthy;
        if (truthy) region.set(() => render(() => valSig.get()));
        else if (fallback) region.set(fallback);
        else region.clear();
    });

    return region.frag;
}

export function keyed<K>(keyFn: () => K, render: (key: K) => Child): Node {
    const region = createRegion();
    let init = false;
    let lastKey: K;

    syncEffect(() => {
        const k = keyFn();
        if (init && Object.is(k, lastKey)) return;
        init = true;
        lastKey = k;
        region.set(() => render(k));
    });

    return region.frag;
}

interface ListEntry<T> {
    item: Signal<T>;
    index: Signal<number>;
    node: Node;
    dispose: () => void;
}

export function list<T, K>(
    itemsFn: () => readonly T[],
    keyFn: (item: T, index: number) => K,
    render: (item: () => T, index: () => number) => Node,
): Node {
    const anchor = document.createComment('');
    const frag = document.createDocumentFragment();
    frag.appendChild(anchor);
    const ctx = captureContext();
    const entries = new Map<K, ListEntry<T>>();

    syncEffect(() => {
        const items = itemsFn();
        const nextOrder = items.map(keyFn);
        const nextKeys = new Set(nextOrder);

        for (const [k, entry] of entries) {
            if (!nextKeys.has(k)) {
                entry.dispose();
                entry.node.parentNode?.removeChild(entry.node);
                entries.delete(k);
            }
        }

        const parent = anchor.parentNode;
        let cursor: Node = anchor;
        for (let i = items.length - 1; i >= 0; i--) {
            const item = items[i];
            const k = nextOrder[i];
            let entry = entries.get(k);
            if (entry) {
                entry.item.set(item);
                entry.index.set(i);
            } else {
                const itemSig = signal(item);
                const indexSig = signal(i);
                let node!: Node;
                const dispose = effectRoot(() => {
                    node = runWithContext(ctx, () =>
                        render(
                            () => itemSig.get(),
                            () => indexSig.get(),
                        ),
                    );
                });
                entry = { item: itemSig, index: indexSig, node, dispose };
                entries.set(k, entry);
            }
            if (parent && entry.node.nextSibling !== cursor) {
                parent.insertBefore(entry.node, cursor);
            }
            cursor = entry.node;
        }
    });

    onCleanup(() => {
        for (const entry of entries.values()) {
            entry.dispose();
            entry.node.parentNode?.removeChild(entry.node);
        }
        entries.clear();
    });

    return frag;
}

export function mountView(target: ParentNode, build: () => Child): () => void {
    const nodes: Node[] = [];
    const dispose = effectRoot(() => {
        const frag = document.createDocumentFragment();
        appendChild(frag, build());
        nodes.push(...frag.childNodes);
        target.appendChild(frag);
    });
    return () => {
        dispose();
        for (const n of nodes) n.parentNode?.removeChild(n);
    };
}

export const cx = (...parts: (string | false | null | undefined)[]): string =>
    parts.filter(Boolean).join(' ');

export function icon(
    name: MaybeFn<IconName>,
    opts?: {
        size?: number | string;
        weight?: MaybeFn<IconWeight>;
        color?: string;
        class?: MaybeFn<string>;
        label?: string;
    },
): SVGElement {
    const size = opts?.size ?? 24;
    return svg(
        'svg',
        {
            xmlns: SVG_NS,
            viewBox: '0 0 64 64',
            width: size,
            height: size,
            fill: opts?.color ?? 'currentColor',
            class: opts?.class,
            'aria-hidden': opts?.label ? undefined : 'true',
            role: opts?.label ? 'img' : undefined,
            'aria-label': opts?.label,
            focusable: 'false',
        },
        svg('path', {
            d: () => {
                const n = resolve(name);
                const w = resolve(opts?.weight ?? 'regular');
                return icons[w]?.[n] ?? icons.regular[n] ?? '';
            },
        }),
    );
}

export function sanitizedHtml(opts: {
    html: MaybeFn<string | undefined>;
    class?: MaybeFn<string | undefined>;
    tag?: 'div' | 'dd';
}): HTMLElement {
    const host = h(opts.tag ?? 'div', { class: opts.class });
    syncEffect(() => {
        host.replaceChildren(renderIiifRichText(resolve(opts.html) || ''));
    });
    return host;
}

export function pluginMountHost(getThunk: () => PluginMountThunk): HTMLElement {
    const host = h('div', 'plugin-mount');
    const current = computed(getThunk);
    effect(() => {
        const thunk = current.get();
        const cleanup = untrack(() => thunk(host));
        return () => {
            if (typeof cleanup === 'function') cleanup();
        };
    });
    return host;
}

export function attachAction<T>(
    node: HTMLElement,
    action: (
        el: HTMLElement,
        opts: T,
    ) => { update?: (o: T) => void; destroy?: () => void },
    getOpts: () => T,
): void {
    let handle: { update?: (o: T) => void; destroy?: () => void } | null = null;
    effect(() => {
        const opts = getOpts();
        if (!handle) handle = action(node, opts);
        else handle.update?.(opts);
    });
    onCleanup(() => {
        handle?.destroy?.();
        handle = null;
    });
}

export function pluginIcon(
    desc: MaybeFn<IconDescriptor | undefined>,
    opts?: {
        size?: number | string;
        color?: string;
        class?: string;
        label?: string;
    },
): SVGElement {
    const size = opts?.size ?? 24;
    const node = svg('svg', {
        xmlns: SVG_NS,
        width: size,
        height: size,
        viewBox: () => resolve(desc)?.viewBox ?? '0 0 256 256',
        fill: opts?.color ?? 'currentColor',
        class: opts?.class,
        role: opts?.label ? 'img' : undefined,
        'aria-label': opts?.label,
        'aria-hidden': opts?.label ? undefined : 'true',
        focusable: 'false',
    });
    let inner: string | undefined;
    syncEffect(() => {
        const next = resolve(desc)?.inner ?? '';
        if (next !== inner) node.innerHTML = inner = next;
    });
    return node;
}

// ---- Lightweight UI primitives ----

export type UiVariant =
    | 'default'
    | 'primary'
    | 'neutral'
    | 'success'
    | 'warning'
    | 'error';
export type UiSize = 'xs' | 'sm' | 'md' | 'lg';

const SIZES = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
const FONT_SIZE = ['.6875rem', '.75rem', '.875rem', '1.125rem'];
const BTN_PAD = ['.5rem', '.75rem', '1rem', '1.25rem'];
const fieldSize = (s: UiSize) =>
    `calc(var(--tri-size-field,.25rem)*${6 + 2 * SIZES.indexOf(s)})`;
const selSize = (s: UiSize | 'xl') =>
    `calc(var(--tri-size-selector,.25rem)*${4 + SIZES.indexOf(s)})`;

function variantVars(prefix: string, v: UiVariant): string {
    if (v === 'default') return '';
    return `--${prefix}-color:var(--tri-color-${v});${v === 'primary' ? `--${prefix}-color-text:var(--tri-color-primary-text);` : ''}--${prefix}-fg:var(--tri-color-${v}-content);`;
}

export interface ButtonOpts extends Props {
    variant?: MaybeFn<UiVariant>;
    size?: UiSize;
    circle?: boolean;
    square?: boolean;
    ghost?: boolean;
    outline?: boolean;
    active?: MaybeFn<boolean>;
}

export function uiButton(
    opts: ButtonOpts,
    ...children: Child[]
): HTMLButtonElement {
    const {
        variant = 'default',
        size = 'md',
        circle,
        square,
        ghost,
        outline,
        active,
        class: cls,
        style,
        type = 'button',
        ...rest
    } = opts;
    const i = SIZES.indexOf(size);
    const baseStyle = `--fontsize:${FONT_SIZE[i]};--btn-p:${BTN_PAD[i]};--size:${fieldSize(size)};`;
    const baseCls = cx(
        'btn',
        circle && 'circle',
        square && 'square',
        ghost && 'ghost',
        outline && 'outline',
    );
    return h(
        'button',
        {
            ...rest,
            type,
            class: () =>
                cx(
                    baseCls,
                    active && resolve(active) && 'active',
                    cls && resolve(cls),
                ),
            style: () =>
                `${baseStyle}${variantVars('btn', resolve(variant))}${(style && resolve(style)) || ''}`,
        },
        ...children,
    );
}

export function uiBadge(
    opts: {
        variant?: UiVariant;
        size?: UiSize;
        outline?: boolean;
        soft?: boolean;
        class?: string;
        style?: string;
    },
    ...children: Child[]
): HTMLSpanElement {
    const {
        variant = 'default',
        size = 'md',
        outline,
        soft,
        class: cls,
        style = '',
    } = opts;
    return h(
        'span',
        {
            class: cx('badge', outline && 'outline', soft && 'soft', cls),
            style: `--size:${selSize(size)};${variantVars('badge', variant)}${style}`,
        },
        ...children,
    );
}

export const uiSpinner = (opts?: {
    size?: UiSize | 'xl';
    class?: string;
    style?: string;
}): HTMLSpanElement =>
    h('span', {
        class: cx('loading', opts?.class),
        style: `width:${selSize(opts?.size ?? 'md')};${opts?.style ?? ''}`,
        role: 'status',
        'aria-live': 'polite',
    });

export function uiTextInput(opts: {
    value: () => string;
    onInput: (val: string) => void;
    size?: UiSize;
    ghost?: boolean;
    type?: string;
    placeholder?: MaybeFn<string>;
    disabled?: MaybeFn<boolean>;
    class?: string;
    style?: string;
    onkeydown?: (e: KeyboardEvent) => void;
    'aria-label'?: MaybeFn<string>;
    ref?: (el: HTMLInputElement) => void;
}): HTMLInputElement {
    const node = h('input', {
        type: opts.type ?? 'text',
        class: cx('input', opts.ghost && 'ghost', opts.class),
        style: `--size:${fieldSize(opts.size ?? 'md')};${opts.style ?? ''}`,
        value: opts.value,
        placeholder: opts.placeholder,
        disabled: opts.disabled,
        'aria-label': opts['aria-label'],
        oninput: (e: Event) =>
            opts.onInput((e.currentTarget as HTMLInputElement).value),
        onkeydown: opts.onkeydown,
        ref: opts.ref,
    });
    const doc = node.ownerDocument;
    const onReset = (e: Event) => {
        if (e.target === node.form) {
            queueMicrotask(() => opts.onInput(node.value));
        }
    };
    doc.addEventListener('reset', onReset, true);
    onCleanup(() => doc.removeEventListener('reset', onReset, true));
    return node;
}

export interface NativeSelectOption {
    value: string;
    label: string;
    disabled?: boolean;
}

export function uiNativeSelect(
    opts: Props & {
        value: () => string;
        options: () => NativeSelectOption[];
        size?: UiSize;
        class?: string;
        style?: string;
    },
): HTMLSelectElement {
    const {
        value,
        options,
        size = 'md',
        class: cls,
        style = '',
        ...rest
    } = opts;
    const sel = h('select', {
        ...rest,
        class: cx('native-select', cls),
        style: `--size:${fieldSize(size)};--fontsize:${FONT_SIZE[SIZES.indexOf(size)]};${style}`,
    });
    // An in-page picker is a nested overlay: its Escape must not also dismiss the panel around it.
    sel.addEventListener('keydown', (e) => {
        if (
            e.key === 'Escape' &&
            CSS.supports('selector(:open)') &&
            sel.matches(':open')
        )
            e.stopPropagation();
    });
    // Gives `base-select` an author label box: its own UA label cannot be ellipsized.
    const label = h('button', null, h('selectedcontent'));
    syncEffect(() => {
        const listOpts = options();
        const cur = value();
        sel.replaceChildren(label);
        for (const o of listOpts) {
            const opt = document.createElement('option');
            opt.value = o.value;
            opt.textContent = o.label;
            opt.disabled = !!o.disabled;
            sel.appendChild(opt);
        }
        sel.selectedIndex = listOpts.findIndex((o) => o.value === cur);
    });
    return sel;
}

export function uiRange(
    opts: Props & {
        value: () => number;
        size?: UiSize;
        onInput?: (value: number, e: Event) => void;
    },
): HTMLInputElement {
    const {
        value,
        size = 'md',
        onInput,
        class: cls,
        style = '',
        ...rest
    } = opts;
    return h('input', {
        ...rest,
        type: 'range',
        class: cx('range', typeof cls === 'string' ? cls : undefined),
        style: `--range-thumb-size:${selSize(size)};${typeof style === 'string' ? style : ''}`,
        value: () => String(value()),
        oninput: (e: Event) =>
            onInput?.((e.currentTarget as HTMLInputElement).valueAsNumber, e),
    });
}
