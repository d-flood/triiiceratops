// @vitest-environment node
/** Consumer-bundle regression over the built ESM entry. */

import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, type Rollup } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const ENTRY = join(DIST, 'index.js');
const IIFE = join(DIST, 'iife.js');

/** The peers the ESM build declares; a consumer's bundler resolves them. */
const PEERS = ['@triiiceratops/plugin-sdk', 'triiiceratops'];

/**
 * Bundle a consumer that imports one export and re-exports it.
 *
 * Re-exported rather than merely referenced so the export cannot be shaken away
 * as unused, which would leave every assertion below passing over an empty
 * bundle. The peers stay external exactly as a host application's build leaves
 * them, so what remains is this package's own retained graph and nothing else.
 */
async function bundleConsumer(): Promise<string> {
    const dir = mkdtempSync(join(tmpdir(), 'tri-consumer-'));
    const entry = join(dir, 'consumer.js');
    writeFileSync(
        entry,
        `export { ImageManipulationPlugin } from ${JSON.stringify(ENTRY)};\n`,
    );

    const result = (await build({
        logLevel: 'error',
        configFile: false,
        build: {
            write: false,
            minify: false,
            lib: { entry, formats: ['es'], fileName: () => 'consumer.js' },
            rollupOptions: {
                external: PEERS.map((peer) => new RegExp(`^${peer}(/|$)`)),
            },
        },
    })) as Rollup.RollupOutput[];

    const chunk = result[0]?.output.find(
        (output) => output.type === 'chunk' && output.isEntry,
    );
    if (chunk?.type !== 'chunk') {
        throw new Error('bundling the consumer emitted no entry chunk');
    }
    return chunk.code;
}

describe('the built ESM entry survives a consumer bundle', () => {
    it('has a build to inspect', () => {
        expect(
            existsSync(ENTRY),
            `${ENTRY} is missing — run \`pnpm --filter @triiiceratops/plugin-image-manipulation build\``,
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

        it('re-exports ImageManipulationPlugin', () => {
            expect(consumer).toMatch(/\bImageManipulationPlugin\b/);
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

        it('keeps the package-owned global stylesheet, minified', () => {
            // The one required side effect a bundler could plausibly shake out of
            // the plugin's graph: the sheet reaches the bundle as a string literal
            // installed through the SDK style service, not as a CSS asset, so
            // nothing but this notices if it goes. The marker is in its MINIFIED
            // shape — no space before the brace — so a build that stopped running
            // `minifyCss` over the `?raw` import fails here too.
            expect(consumer).toContain(
                '[data-flyout-panel].down .tri-im-cluster{',
            );
        });
    });
});

describe('the built IIFE', () => {
    it("reads core's toolkit off the namespace instead of bundling it", () => {
        const iife = existsSync(IIFE) ? readFileSync(IIFE, 'utf8') : '';
        expect(iife, `${IIFE} is missing`).not.toBe('');
        expect(iife).toContain('window.Triiiceratops.ui');
        // A bundled copy would be minified; only a forwarder names its member.
        expect(iife).toMatch(/["']uiRange["']/);
    });
});
