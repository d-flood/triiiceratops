// @vitest-environment node
/** Consumer-bundle regression over the built ESM entry. */

import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, defaultClientConditions, type Rollup } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

const ENTRY = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../dist/index.js',
);

/** The peers the ESM build declares; a consumer's bundler resolves them. */
const PEERS = ['@triiiceratops/plugin-sdk', 'triiiceratops', 'vitest'];

/**
 * Bundle a consumer that imports one export and re-exports it.
 *
 * Re-exported rather than merely referenced so the export cannot be shaken away
 * as unused, which would leave every assertion below passing over an empty
 * bundle. The peers stay external exactly as a host application's build leaves
 * them, so what remains is this package's own retained graph and nothing else.
 */
async function bundleConsumer(conditions?: string[]): Promise<string> {
    const dir = mkdtempSync(join(tmpdir(), 'tri-consumer-'));
    const entry = join(dir, 'consumer.js');
    writeFileSync(
        entry,
        `export { AnnotationEditorPlugin } from ${JSON.stringify(ENTRY)};\n`,
    );

    const result = (await build({
        logLevel: 'error',
        configFile: false,
        ...(conditions ? { resolve: { conditions } } : {}),
        build: {
            write: false,
            minify: false,
            lib: { entry, formats: ['es'], fileName: () => 'consumer.js' },
            rollupOptions: {
                external: [...PEERS, 'svelte'].map(
                    (peer) => new RegExp(`^${peer}(/|$)`),
                ),
            },
        },
    })) as Rollup.RollupOutput[];

    const chunks = (result[0]?.output ?? []).filter(
        (output) => output.type === 'chunk',
    );
    if (!chunks.some((chunk) => chunk.isEntry)) {
        throw new Error('bundling the consumer emitted no entry chunk');
    }
    return chunks.map((chunk) => chunk.code).join('\n');
}

const SVELTE_SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']svelte["']/;

describe('the built ESM entry survives a consumer bundle', () => {
    it('has a build to inspect', () => {
        expect(
            existsSync(ENTRY),
            `${ENTRY} is missing — run \`pnpm --filter @triiiceratops/plugin-annotation-editor build\``,
        ).toBe(true);
    });

    it('keeps the purity annotations a consumer tree-shakes with', () => {
        const entry = existsSync(ENTRY) ? readFileSync(ENTRY, 'utf8') : '';
        expect(
            entry.includes('__PURE__'),
            'no @__PURE__ annotation survived in dist/index.js — the terser ' +
                'pass has stopped preserving them and consumer bundles will ' +
                'retain code they used to drop',
        ).toBe(true);
    });

    describe('bundled into a host application', () => {
        let consumer = '';

        beforeAll(async () => {
            consumer = await bundleConsumer();
        }, 120_000);

        it("reads core's toolkit off the namespace instead of bundling it", () => {
            expect(consumer).toContain('window.Triiiceratops.ui');
            expect(consumer).not.toMatch(/from\s*["']triiiceratops\/ui["']/);
        });

        it('re-exports AnnotationEditorPlugin', () => {
            expect(consumer).toMatch(/\bAnnotationEditorPlugin\b/);
        });

        it('imports nothing but the declared peers', () => {
            // What a consumer's bundle may still reference by bare specifier is
            // exactly the declared peers: anything else here is a dependency
            // this package bundled into the host's application by accident.
            const specifiers = new Set<string>();
            for (const match of consumer.matchAll(/from\s*["']([^"']+)["']/g)) {
                if (match[1]) specifiers.add(match[1]);
            }
            const foreign = [...specifiers].filter(
                (specifier) =>
                    !PEERS.some(
                        (peer) =>
                            specifier === peer ||
                            specifier.startsWith(`${peer}/`),
                    ),
            );
            expect(foreign, foreign.join(', ')).toEqual([]);
            // And the SDK really is reached by specifier rather than inlined:
            // an empty set would satisfy the check above.
            expect([...specifiers]).toContain('@triiiceratops/plugin-sdk');
        });

        it('names no svelte for a host without the optional peer to resolve', () => {
            expect(consumer).not.toMatch(SVELTE_SPECIFIER);
        });
    });

    it("mounts body editors with a Svelte host's own runtime", async () => {
        const consumer = await bundleConsumer([
            'svelte',
            ...defaultClientConditions,
        ]);
        expect(consumer).toMatch(SVELTE_SPECIFIER);
    }, 120_000);
});

describe('the built IIFE', () => {
    it('exposes the factory, so a script-tag host can supply an adapter', () => {
        const iife = readFileSync(resolve(ENTRY, '../iife.js'), 'utf8');
        expect(iife).toMatch(/^var TriiiceratopsPluginAnnotationEditor=/);
        expect(iife).toContain('.createAnnotationEditorPlugin=');
    });

    it("reads core's toolkit off the namespace instead of bundling it", () => {
        const iife = readFileSync(resolve(ENTRY, '../iife.js'), 'utf8');
        expect(iife).toContain('window.Triiiceratops.ui');
        // A bundled copy would be minified; only a forwarder names its member.
        expect(iife).toMatch(/["']uiButton["']/);
    });
});

describe('the optional svelte peer', () => {
    it('starts at the Svelte version the body-editor tests compile with', () => {
        const manifest = JSON.parse(
            readFileSync(
                resolve(
                    dirname(fileURLToPath(import.meta.url)),
                    '../package.json',
                ),
                'utf8',
            ),
        );
        const { version } = createRequire(import.meta.url)(
            'svelte/package.json',
        ) as { version: string };

        expect(manifest.peerDependencies.svelte).toBe(`^${version}`);
        expect(manifest.peerDependenciesMeta.svelte.optional).toBe(true);
    });
});
