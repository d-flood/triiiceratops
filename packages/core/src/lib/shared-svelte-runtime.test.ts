import * as svelte from 'svelte';
import { compile } from 'svelte/compiler';
// eslint-disable-next-line svelte/no-svelte-internal
import * as svelteInternal from 'svelte/internal/client';
import { describe, expect, it } from 'vitest';

import type { SharedSvelteRuntime } from './browser-runtime';
import { SHARED_SVELTE_RUNTIME } from './shared-svelte-runtime';

// The shape the AV plugin's IIFE mounts on the shared runtime: runes mode,
// context read at init, static markup, getter/setter `bind:this` on its only child.
const FIXTURE = `<svelte:options runes />
<script>
    import { getContext } from 'svelte';
    const ctx = getContext('fixture');
    let host = null;
</script>
<div class="panel" data-testid="panel"><div
    bind:this={() => host, (node) => { host = node; ctx.setHost(node); }}
></div></div>`;

const { code } = compile(FIXTURE, {
    generate: 'client',
    filename: 'Fixture.svelte',
}).js;

/** Evaluates the compiled module against `runtime`, as the IIFE's externalized imports do. */
function componentFor(runtime: SharedSvelteRuntime) {
    const body = code
        .replace(/^import .*$/gm, '')
        .replace('export default function', 'return function');
    return new Function('$', 'getContext', body)(
        runtime.svelteInternal,
        runtime.svelte.getContext,
    );
}

async function run(runtime: SharedSvelteRuntime) {
    const target = document.createElement('section');
    document.body.append(target);
    const hosts: (Element | null)[] = [];
    const mount = runtime.svelte.mount as typeof svelte.mount;
    const unmount = runtime.svelte.unmount as typeof svelte.unmount;

    const app = mount(componentFor(runtime), {
        target,
        context: new Map([
            ['fixture', { setHost: (n: Element | null) => hosts.push(n) }],
        ]),
    });
    // Svelte binds in an effect after `mount` returns; compare settled state, not timing.
    await svelte.tick();
    const panel = target.querySelector('[data-testid="panel"]');
    const mounted = {
        html: panel?.outerHTML,
        boundIsFirstChild: hosts[0] === panel?.firstElementChild,
    };
    await unmount(app);
    await svelte.tick();
    const result = {
        mounted,
        hostCalls: hosts.map((h) => h?.tagName ?? null),
        elementsLeft: target.children.length,
    };
    target.remove();
    return result;
}

describe('shared Svelte runtime', () => {
    it('exercises exactly the curated helper set', () => {
        const used = new Set(
            [...code.matchAll(/\$\.(\w+)\(/g)].map((m) => m[1]),
        );
        expect([...used].sort()).toEqual(
            Object.keys(SHARED_SVELTE_RUNTIME.svelteInternal).sort(),
        );
    });

    it('mounts, binds and unmounts a compiled component exactly as Svelte does', async () => {
        const real = await run({ svelte, svelteInternal });
        const shared = await run(SHARED_SVELTE_RUNTIME);

        expect(real.mounted.boundIsFirstChild).toBe(true);
        expect(shared).toEqual(real);
    });
});
