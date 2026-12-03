import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import {
    BOUNDARY_TRIM,
    COMMIT_TRIM,
    FLATTEN_TRIM,
    SSR_HYDRATION_TRIMS,
    applyTrim,
    svelteRuntimeTrims,
} from './svelteRuntimeTrims';

const require = createRequire(import.meta.url);
const svelteRoot = dirname(require.resolve('svelte/package.json'));
const { version } = require('svelte/package.json') as { version: string };

function source(file: string): string {
    return readFileSync(join(svelteRoot, file.slice('svelte/'.length)), 'utf8');
}

type Blocker = { settled: boolean };
type Flatten = (
    blockers: Blocker[],
    sync: Array<() => unknown>,
    async: Array<() => Promise<unknown>>,
    fn: (values: unknown[]) => void,
) => void;

function patchedFlatten(): Flatten {
    const code = applyTrim(FLATTEN_TRIM, source(FLATTEN_TRIM.file));
    const start = code.indexOf('export function flatten(');
    const body = code
        .slice(start, code.indexOf('\n}', start) + 2)
        .replace('export ', '');
    return new Function(
        'is_runes',
        'derived',
        'derived_safe_equal',
        `${body}\nreturn flatten;`,
    )(
        () => true,
        (f: () => unknown) => ({ derived: f }),
        (f: () => unknown) => ({ safe: f }),
    ) as Flatten;
}

type FakeEffect = {
    b?: { is_pending: boolean; defer_effect: (effect: object) => void };
};
type Boundary = (
    node: object,
    props: Record<string, unknown>,
    children: (anchor: object) => void,
) => void;

function patchedBoundary(
    active: FakeEffect,
    batch: { transfer_effects: (d: Set<object>, m: Set<object>) => void },
    block: (fn: () => void, flags: number) => void,
): Boundary {
    const code = applyTrim(BOUNDARY_TRIM, source(BOUNDARY_TRIM.file));
    const start = code.indexOf('export function boundary(');
    const body = code
        .slice(start, code.indexOf('\n}', start) + 2)
        .replace('export ', '');
    return new Function(
        'block',
        'branch',
        'active_effect',
        'current_batch',
        'defer_effect',
        'flags',
        `${body}\nreturn boundary;`,
    )(
        block,
        (fn: () => void) => fn(),
        active,
        batch,
        (effect: object, dirty: Set<object>) => dirty.add(effect),
        42,
    ) as Boundary;
}

describe('SSR hydration trims', () => {
    it('fixes the SSR hydration flag off in the installed Svelte', () => {
        const [flag, entry] = SSR_HYDRATION_TRIMS;
        const code = applyTrim(flag, source(flag.file));
        expect(code).toContain('export const hydrating = false;');
        expect(code).toContain('export function set_hydrating(value) {}');
        expect(code).not.toContain('export let hydrating');

        const legacy = applyTrim(entry, source(entry.file));
        expect(legacy).toContain('this.#instance = mount(options.component, {');
        expect(legacy).not.toContain('options.hydrate ? hydrate : mount');
    });
});

describe('flatten trim', () => {
    it('replaces the whole of flatten in the installed Svelte', () => {
        const code = applyTrim(FLATTEN_TRIM, source(FLATTEN_TRIM.file));
        expect(code).not.toContain('async_derived(expression)');
        expect(code).toContain('export function run_after_blockers(');
    });

    it('passes settled blockers and sync values straight to fn', () => {
        const fn = vi.fn();
        const sync = [() => 1, () => 2];
        patchedFlatten()([{ settled: true }], sync, [], fn);
        expect(fn).toHaveBeenCalledWith([
            { derived: sync[0] },
            { derived: sync[1] },
        ]);
    });

    it('throws on an unsettled blocker', () => {
        const fn = vi.fn();
        expect(() =>
            patchedFlatten()(
                [{ settled: true }, { settled: false }],
                [],
                [],
                fn,
            ),
        ).toThrow(
            'triiiceratops: async template effects are not supported in the element build',
        );
        expect(fn).not.toHaveBeenCalled();
    });

    it('throws on an async expression', () => {
        expect(() =>
            patchedFlatten()([], [], [() => Promise.resolve(1)], vi.fn()),
        ).toThrow(/async template effects are not supported/);
    });
});

describe('boundary trim', () => {
    it('stops constructing Boundary in the installed Svelte', () => {
        const code = applyTrim(BOUNDARY_TRIM, source(BOUNDARY_TRIM.file));
        expect(code).not.toContain('new Boundary(');
        expect(code).toContain('export function pending()');
    });

    it('reproduces what Boundary and Batch do without async or error handlers', () => {
        const boundary = source(BOUNDARY_TRIM.file);
        for (const text of [
            'effect.b = this;',
            '}, flags);',
            'this.is_pending = this.has_pending_snippet();',
            'batch.transfer_effects(this.#dirty_effects, this.#maybe_dirty_effects);',
            'defer_effect(effect, this.#dirty_effects, this.#maybe_dirty_effects);',
            'if (!this.#props.onerror && !this.#props.failed) {\n\t\t\tthrow error;',
        ]) {
            expect(boundary).toContain(text);
        }
        expect(source(COMMIT_TRIM.file)).toContain('effect.b?.is_pending &&');
        expect(source(COMMIT_TRIM.file)).toContain(
            'effect.b.defer_effect(effect);',
        );
    });

    it('renders in a transparent block and hands deferred effects to the batch after', () => {
        const active: FakeEffect = {};
        const transfer = vi.fn();
        const block = vi.fn((fn: () => void) => fn());
        const effect = {};
        const anchor = {};
        let pendingWhileRendering: boolean | undefined;
        patchedBoundary(active, { transfer_effects: transfer }, block)(
            anchor,
            { pending: () => {} },
            (node) => {
                expect(node).toBe(anchor);
                pendingWhileRendering = active.b?.is_pending;
                active.b?.defer_effect(effect);
                expect(transfer).not.toHaveBeenCalled();
            },
        );
        expect(block).toHaveBeenCalledWith(expect.any(Function), 42);
        expect(pendingWhileRendering).toBe(true);
        expect(active.b?.is_pending).toBe(false);
        expect(transfer).toHaveBeenCalledWith(new Set([effect]), new Set());
    });

    it('does not defer without a pending snippet', () => {
        const active: FakeEffect = {};
        let pendingWhileRendering: boolean | undefined;
        patchedBoundary(active, { transfer_effects: vi.fn() }, (fn) => fn())(
            {},
            {},
            () => {
                pendingWhileRendering = active.b?.is_pending;
            },
        );
        expect(pendingWhileRendering).toBe(false);
    });

    it('rethrows a render error without handing effects to the batch', () => {
        const transfer = vi.fn();
        const boundary = patchedBoundary(
            {},
            { transfer_effects: transfer },
            (fn) => fn(),
        );
        const error = new Error('render');
        expect(() =>
            boundary({}, { pending: () => {} }, () => {
                throw error;
            }),
        ).toThrow(error);
        expect(transfer).not.toHaveBeenCalled();
    });

    it('throws on error handlers', () => {
        for (const props of [{ onerror: undefined }, { failed: () => {} }]) {
            const block = vi.fn();
            expect(() =>
                patchedBoundary({}, { transfer_effects: vi.fn() }, block)(
                    {},
                    props,
                    vi.fn(),
                ),
            ).toThrow(
                'triiiceratops: <svelte:boundary> error handling is not supported in the element build',
            );
            expect(block).not.toHaveBeenCalled();
        }
    });
});

describe('commit trim', () => {
    it('replaces only the body of #commit in the installed Svelte', () => {
        const code = applyTrim(COMMIT_TRIM, source(COMMIT_TRIM.file));
        expect(code).toContain(
            COMMIT_TRIM.replacement +
                '\n\n\t/**\n\t * @param {boolean} blocking',
        );
        expect(code).toContain('this.#commit();');
        expect(code).not.toContain('mark_effects(source, others');
    });
});

describe('applyTrim', () => {
    it('throws naming the file, Svelte version and expected text', () => {
        for (const trim of [
            ...SSR_HYDRATION_TRIMS,
            FLATTEN_TRIM,
            BOUNDARY_TRIM,
            COMMIT_TRIM,
        ]) {
            const error = (() => {
                try {
                    applyTrim(trim, 'export const unrelated = 1;\n');
                } catch (e) {
                    return (e as Error).message;
                }
            })();
            expect(error).toContain(trim.file);
            expect(error).toContain(`svelte@${version}`);
            expect(error).toContain(trim.expected);
        }
    });

    it('throws when flatten has no closing brace after its sync path', () => {
        expect(() =>
            applyTrim(FLATTEN_TRIM, FLATTEN_TRIM.expected + '\n\t// …'),
        ).toThrow(FLATTEN_TRIM.file);
    });
});

describe('svelteRuntimeTrims', () => {
    type Hooks = {
        transform: (code: string, id: string) => { code: string } | null;
        buildEnd: (error?: Error) => void;
    };

    it('refuses a config with experimental.async on', () => {
        expect(() =>
            svelteRuntimeTrims({ experimental: { async: true } }),
        ).toThrow(/experimental\.async/);
    });

    it('fails the build when a trimmed module never reached it', () => {
        const plugin = svelteRuntimeTrims({}) as unknown as Hooks;
        const flag = SSR_HYDRATION_TRIMS[0];
        plugin.transform(source(flag.file), `/x/node_modules/${flag.file}`);
        expect(() => plugin.buildEnd()).toThrow(FLATTEN_TRIM.file);
        expect(() => plugin.buildEnd(new Error('earlier'))).not.toThrow();
    });

    it('leaves other modules alone', () => {
        const plugin = svelteRuntimeTrims({}) as unknown as Hooks;
        expect(plugin.transform('x', '/x/src/lib/hydration.js')).toBeNull();
    });
});
