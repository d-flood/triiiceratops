/**
 * Zero-dependency compatibility shim for the curated shared Svelte runtime
 * (`window.Triiiceratops.svelte` / `window.Triiiceratops.svelteInternal`).
 *
 * Implements the exact 3 public and 7 internal Svelte 5 client helpers that
 * first-party plugins (`@triiiceratops/plugin-av`) call, without bundling
 * Svelte's ~50 KB runtime into core.
 */

import type { SharedSvelteRuntime } from './browser-runtime.js';

interface ShimInstance {
    ctx: Map<unknown, unknown>;
    cleanups: (() => void)[];
    nodes: Node[];
}

const stack: ShimInstance[] = [];

function current(): ShimInstance | undefined {
    return stack[stack.length - 1];
}

function getContext<T>(key: unknown): T {
    return current()?.ctx.get(key) as T;
}

function mount(
    component: (anchor: Node, props: Record<string, unknown>) => void,
    options: {
        target: Element;
        props?: Record<string, unknown>;
        context?: Map<unknown, unknown>;
    },
): ShimInstance {
    const inst: ShimInstance = {
        ctx: options.context ?? new Map(),
        cleanups: [],
        nodes: [],
    };
    const anchor = options.target.ownerDocument.createComment('');
    options.target.appendChild(anchor);
    inst.nodes.push(anchor);
    stack.push(inst);
    try {
        component(anchor, options.props ?? {});
    } finally {
        stack.pop();
    }
    return inst;
}

function unmount(inst: ShimInstance | undefined): Promise<void> {
    if (inst) {
        for (let i = inst.cleanups.length - 1; i >= 0; i--) {
            inst.cleanups[i]();
        }
        inst.cleanups.length = 0;
        for (const n of inst.nodes) n.parentNode?.removeChild(n);
        inst.nodes.length = 0;
    }
    return Promise.resolve();
}

function from_html(html: string): () => Node {
    let tpl: HTMLTemplateElement | null = null;
    return () => {
        if (!tpl) {
            tpl = document.createElement('template');
            tpl.innerHTML = html;
        }
        return tpl.content.firstChild!.cloneNode(true);
    };
}

function push(_props?: unknown, _runes?: boolean): void {
    // Component frame is established by `mount`.
}

function pop(): void {
    // Component frame is torn down by `mount`.
}

function child(node: Node): ChildNode | null {
    return node.firstChild;
}

function reset(_node: Node): void {
    // No-op without SSR hydration.
}

function bind_this(
    el: Node,
    setter: (value: unknown) => void,
    _getter?: () => unknown,
): void {
    setter(el);
    current()?.cleanups.push(() => setter(null));
}

function append(anchor: Node, node: Node): void {
    anchor.parentNode?.insertBefore(node, anchor);
    current()?.nodes.push(node);
}

export const SHARED_SVELTE_RUNTIME: SharedSvelteRuntime = {
    svelte: { mount, unmount, getContext },
    svelteInternal: {
        append,
        bind_this,
        child,
        from_html,
        pop,
        push,
        reset,
    },
};
