// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite';

import {
    pluginBuild,
    coreUtilNames,
    runtimeModule,
    uiExportNames,
    type PluginBuildOptions,
} from './pluginBuild';

const OPTIONS: PluginBuildOptions = {
    root: '/pkg',
    name: 'demo',
    globalName: 'TriiiceratopsDemo',
    entries: { index: 'src/index.ts', testing: 'src/testing.ts' },
    iifeEntry: 'src/iife.ts',
    extraExternal: ['extra'],
    iifeLazyChunks: { 'lazy-lib': 'lazy.js' },
};

function configFor(format: string | undefined, options = OPTIONS) {
    vi.stubEnv('BUILD_FORMAT', format);
    return pluginBuild(options);
}

type Hooks = {
    resolveId: (source: string) => unknown;
    renderDynamicImport: (options: {
        targetModuleId: string | null;
    }) => unknown;
    generateBundle: (this: unknown) => Promise<void>;
    load: (id: string) => Promise<string | null>;
};

function plugin(config: ReturnType<typeof pluginBuild>, name: string) {
    return (config.plugins as Plugin[])
        .flat()
        .find((p) => p?.name === name) as unknown as Hooks;
}

afterEach(() => vi.unstubAllEnvs());

describe('pluginBuild', () => {
    it('builds every entry as split ES with peers external', () => {
        const { build } = configFor(undefined);
        expect(build?.lib).toEqual({
            entry: {
                index: '/pkg/src/index.ts',
                testing: '/pkg/src/testing.ts',
            },
            formats: ['es'],
        });
        const external = build?.rollupOptions?.external as (
            id: string,
        ) => boolean;
        expect(
            [
                'triiiceratops/selectors',
                '@triiiceratops/plugin-sdk',
                'extra',
            ].every(external),
        ).toBe(true);
        expect(external('pdf-lib')).toBe(false);
        // Served from the running viewer instead; see the runtime plugin.
        for (const id of [
            'triiiceratops',
            'triiiceratops/image-export',
            'triiiceratops/ui',
        ]) {
            expect(external(id), id).toBe(false);
        }
        expect(build?.rollupOptions?.output).toEqual({
            entryFileNames: '[name].js',
            chunkFileNames: 'chunks/[name]-[hash].js',
        });
        expect(build?.outDir).toBe('dist');
    });

    it('builds a single entry as one ES file', () => {
        const config = configFor('es', {
            ...OPTIONS,
            entries: { index: 'src/index.ts' },
        });
        const lib = config.build?.lib as unknown as { fileName: () => string };
        expect(lib).toMatchObject({
            entry: '/pkg/src/index.ts',
            formats: ['es'],
        });
        expect(lib.fileName()).toBe('index.js');
        expect(config.build?.rollupOptions?.output).toEqual({
            inlineDynamicImports: true,
        });
    });

    it('bundles everything into one IIFE with the lazy-chunk loader', () => {
        const config = configFor('iife');
        const lib = config.build?.lib as unknown as { fileName: () => string };
        expect(lib).toMatchObject({
            entry: '/pkg/src/iife.ts',
            formats: ['iife'],
            name: 'TriiiceratopsDemo',
        });
        expect(lib.fileName()).toBe('iife.js');
        expect(config.build?.rollupOptions?.external).toEqual([]);
        expect(config.build?.rollupOptions?.output).toMatchObject({
            inlineDynamicImports: true,
            intro: expect.stringContaining('__triChunkImport'),
        });
        expect(plugin(config, 'demo-lazy-chunks')).toBeDefined();
    });

    it('adds no loader to an IIFE without lazy chunks', () => {
        const config = configFor('iife', { ...OPTIONS, iifeLazyChunks: {} });
        expect(config.build?.rollupOptions?.output).toEqual({
            inlineDynamicImports: true,
        });
        expect(plugin(config, 'demo-lazy-chunks')).toBeUndefined();
    });
});

describe('the runtime toolkit', () => {
    it('lists every value triiiceratops/ui exports', async () => {
        const source = readFileSync(
            new URL('../lib/ui.ts', import.meta.url),
            'utf8',
        );
        const ui = await import('../lib/ui');
        expect(uiExportNames(source).sort()).toEqual(Object.keys(ui).sort());
        // The forwarders construct capitalized names and call the rest.
        for (const [name, value] of Object.entries(ui)) {
            expect(typeof value, name).toBe('function');
            expect(/^class\b/.test(String(value)), name).toBe(
                /^[A-Z]/.test(name),
            );
        }
    });

    it('lists every utility core publishes on its namespace', async () => {
        const source = readFileSync(
            new URL('../lib/shared-core-utils.ts', import.meta.url),
            'utf8',
        );
        const { SHARED_CORE_UTILS } = await import('../lib/shared-core-utils');
        expect(coreUtilNames(source).sort()).toEqual(
            Object.keys(SHARED_CORE_UTILS).sort(),
        );
    });

    it('re-exports the names it does not forward from the module itself', () => {
        const code = runtimeModule('core', ['getCanvasId'], 'triiiceratops/x');
        expect(code).toContain("export * from 'triiiceratops/x';");
        expect(code).toContain('window.Triiiceratops.core');
        expect(code).toContain("call('getCanvasId')");
    });

    it('forwards calls and construction to the running core, read per use', async () => {
        class Box {
            constructor(readonly value: number) {}
        }
        const module = await import(
            `data:text/javascript,${encodeURIComponent(
                runtimeModule('ui', ['double', 'Box']),
            )}`
        );
        vi.stubGlobal('window', {
            Triiiceratops: { ui: { double: (n: number) => n * 2, Box } },
        });
        expect(module.double(4)).toBe(8);
        expect(new module.Box(3)).toEqual(new Box(3));
        vi.unstubAllGlobals();
    });
});

describe('the lazy-chunk plugin', () => {
    const lazy = () => plugin(configFor('iife'), 'demo-lazy-chunks');

    it('externalizes a lazy specifier under its chunk file name', () => {
        expect(lazy().resolveId('lazy-lib')).toEqual({
            id: 'lazy.js',
            external: true,
        });
        expect(lazy().resolveId('other')).toBeNull();
    });

    it('routes only the lazy chunks through the loader', () => {
        expect(
            lazy().renderDynamicImport({ targetModuleId: 'lazy.js' }),
        ).toEqual({
            left: '__triChunkImport(',
            right: ')',
        });
        expect(
            lazy().renderDynamicImport({ targetModuleId: 'other.js' }),
        ).toBeNull();
        expect(lazy().renderDynamicImport({ targetModuleId: null })).toBeNull();
    });

    it('fails when a lazy specifier cannot be resolved', async () => {
        await expect(
            lazy().generateBundle.call({ resolve: async () => null }),
        ).rejects.toThrow(/cannot resolve lazy-lib/);
    });
});

describe('the raw-CSS plugin', () => {
    const raw = () => plugin(configFor(undefined), 'demo-minify-raw-css');

    it('minifies a raw stylesheet into a string export', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'plugin-build-'));
        const file = join(dir, 'a.css');
        writeFileSync(file, '.a {\n    color: red;\n}\n');
        const code = await raw().load(`${file}?raw`);
        expect(code).toMatch(
            /^export default ".a\s*\{\s*color:\s*red;?\s*\}";$/,
        );
    });

    it('leaves every other module alone', async () => {
        expect(await raw().load('/abs/a.css')).toBeNull();
    });
});
