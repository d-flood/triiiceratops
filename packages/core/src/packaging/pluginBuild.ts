/*
 * The packaging policy the first-party plugin builds share (build-time tooling —
 * lives in src/packaging, never published).
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { build, type Plugin, type Rollup, type UserConfig } from 'vite';

import { minifyCss } from './minifyCss';
import { minifyChunk, terserPass } from './terserPass';

/** The suffix a package's global stylesheet is imported under. */
const RAW_CSS_QUERY = '.css?raw';

/**
 * Core and the SDK are declared peers of every first-party plugin, so the ESM
 * build leaves them for the consumer's bundler to resolve and dedupe against
 * the copies the host already has.
 *
 * Matched by PATTERN, not by name: Rollup compares a string external against the
 * exact module id, so `'triiiceratops'` alone leaves `triiiceratops/image-export`
 * — whose pure IIIF and canvas helpers these plugins import — to be bundled in,
 * which is a private copy of core's helpers and precisely what the peer contract
 * exists to prevent.
 */
const PEERS = [/^@triiiceratops\/plugin-sdk(\/|$)/, /^triiiceratops(\/|$)/];

/**
 * The IIFE reads `triiiceratops/ui` off core's namespace instead of bundling a
 * second engine. Resolved per access so a plugin script may still load first.
 */
const UI = 'triiiceratops/ui';
const UI_GLOBAL = 'new Proxy({},{get:(_,k)=>window.Triiiceratops.ui[k]})';

export interface PluginBuildOptions {
    /** The package directory: `dirname(fileURLToPath(import.meta.url))`. */
    root: string;
    /** Short package slug, used to name this build's plugin instances. */
    name: string;
    /** The IIFE's global name, e.g. `TriiiceratopsPluginPdfExport`. */
    globalName: string;
    /** ESM entries: emitted base name → source path relative to {@link root}. */
    entries: Record<string, string>;
    /** The IIFE entry, relative to {@link root}. */
    iifeEntry: string;
    /** Specifiers the ESM build externalizes on top of core and the SDK. */
    extraExternal?: (string | RegExp)[];
    /**
     * IIFE only: dynamically imported specifiers the IIFE fetches from a
     * self-contained sibling ES module instead of inlining, keyed to that
     * module's fixed file name in `dist/`.
     */
    iifeLazyChunks?: Record<string, string>;
}

/**
 * Minify the package-owned stylesheets `?raw` brings in as strings. A `load`
 * hook rather than a `transform`: by transform time the CSS is already a JS
 * literal Vite's asset suffix produced.
 */
function minifiedRawCss(name: string): Plugin {
    return {
        name: `${name}-minify-raw-css`,
        apply: 'build',
        enforce: 'pre',
        async load(id) {
            if (!id.endsWith(RAW_CSS_QUERY)) return null;
            const css = await readFile(id.slice(0, -'?raw'.length), 'utf8');
            return `export default ${JSON.stringify(minifyCss(css))};`;
        },
    };
}

/**
 * Resolves each lazy chunk against the IIFE's own script URL, which
 * `document.currentScript` only exposes while the bundle evaluates. A failed
 * load is rethrown naming the URL: browsers disagree on whether theirs does.
 * The module map caches a failed fetch for good, so a retry needs a new URL.
 */
const LAZY_CHUNK_INTRO = `
var __triChunkBase =
    (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
var __triChunkFailures = {};
function __triChunkImport(name) {
    var failures = __triChunkFailures[name] || 0;
    var url = (__triChunkBase ? new URL(name, __triChunkBase).href : './' + name) +
        (failures ? '?retry=' + failures : '');
    return import(url).catch(function (cause) {
        __triChunkFailures[name] = failures + 1;
        throw new Error('Failed to load chunk ' + url, { cause: cause });
    });
}
`;

/** Bundle one package into a single import-free, minified ES module. */
async function buildChunk(
    root: string,
    entry: string,
    fileName: string,
): Promise<string> {
    const [output] = (await build({
        root,
        configFile: false,
        logLevel: 'warn',
        build: {
            write: false,
            target: 'es2022',
            minify: true,
            lib: { entry, formats: ['es'], fileName: () => fileName },
            rollupOptions: { output: { inlineDynamicImports: true } },
        },
    })) as Rollup.RollupOutput[];
    const chunk = output?.output.find((file) => file.type === 'chunk');
    if (!chunk) throw new Error(`building ${fileName} emitted no chunk`);
    return minifyChunk(
        chunk.code,
        {
            compress: { passes: 3 },
            mangle: true,
            module: true,
            format: { comments: 'some' },
        },
        fileName,
    );
}

/**
 * Take each lazy specifier out of the IIFE's graph, point its `import()` at
 * {@link LAZY_CHUNK_INTRO}'s loader, and emit the chunk beside the IIFE.
 * Rollup cannot code-split an IIFE, so the chunk is a build of its own.
 */
function lazyChunks(
    name: string,
    root: string,
    chunks: Record<string, string>,
): Plugin {
    const files = Object.values(chunks);
    return {
        name: `${name}-lazy-chunks`,
        apply: 'build',
        enforce: 'pre',
        resolveId(source) {
            const fileName = chunks[source];
            return fileName ? { id: fileName, external: true } : null;
        },
        renderDynamicImport({ targetModuleId }) {
            return targetModuleId && files.includes(targetModuleId)
                ? { left: '__triChunkImport(', right: ')' }
                : null;
        },
        async generateBundle() {
            for (const [specifier, fileName] of Object.entries(chunks)) {
                const resolved = await this.resolve(
                    specifier,
                    resolve(root, 'package.json'),
                    { skipSelf: true },
                );
                if (!resolved) throw new Error(`cannot resolve ${specifier}`);
                this.emitFile({
                    type: 'asset',
                    fileName,
                    source: await buildChunk(root, resolved.id, fileName),
                });
            }
        },
    };
}

/**
 * The Vite config for one first-party plugin in one output format, chosen by
 * `BUILD_FORMAT` (`iife`, else `es`).
 */
export function pluginBuild({
    root,
    name,
    globalName,
    entries,
    iifeEntry,
    extraExternal = [],
    iifeLazyChunks = {},
}: PluginBuildOptions): UserConfig {
    const iife = process.env.BUILD_FORMAT === 'iife';
    const chunked = iife && Object.keys(iifeLazyChunks).length > 0;

    const names = Object.keys(entries);
    const single = names.length === 1 ? names[0] : undefined;
    const path = (relative: string) => resolve(root, relative);

    const lib = iife
        ? {
              entry: path(iifeEntry),
              formats: ['iife' as const],
              name: globalName,
              fileName: () => 'iife.js',
          }
        : single !== undefined
          ? {
                entry: path(entries[single]!),
                formats: ['es' as const],
                fileName: () => `${single}.js`,
            }
          : {
                entry: Object.fromEntries(
                    names.map((entry) => [entry, path(entries[entry]!)]),
                ),
                formats: ['es' as const],
            };

    return {
        plugins: [
            minifiedRawCss(name),
            ...(chunked ? [lazyChunks(name, root, iifeLazyChunks)] : []),
            terserPass(`${name}-terser`, {
                compress: { passes: 3 },
                mangle: true,
                module: !iife,
                format: {
                    comments: 'some',
                    preserve_annotations: !iife,
                },
            }),
        ],
        build: {
            // Lowering private fields leaks helpers outside Vite's generated IIFE.
            target: 'es2022',
            minify: true,
            lib,
            rollupOptions: {
                external: iife ? [UI] : [...PEERS, ...extraExternal],
                output:
                    // A multi-entry ES build cannot inline its dynamic imports;
                    // it splits shared code into hashed chunks a consumer's
                    // bundler re-splits. Every other output here is one file.
                    iife || single !== undefined
                        ? {
                              inlineDynamicImports: true,
                              ...(iife ? { globals: { [UI]: UI_GLOBAL } } : {}),
                              ...(chunked ? { intro: LAZY_CHUNK_INTRO } : {}),
                          }
                        : {
                              entryFileNames: '[name].js',
                              chunkFileNames: 'chunks/[name]-[hash].js',
                          },
            },
            outDir: 'dist',
            emptyOutDir: false,
        },
    };
}
