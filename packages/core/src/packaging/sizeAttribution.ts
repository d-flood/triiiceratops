import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

import { elementTerserOptions } from './terserElement';
import { minifyChunk } from './terserPass';

export function classifyModule(repoRoot: string, moduleId: string) {
    const path = moduleId.replace(/^\0/, '');
    const id = (isAbsolute(path) ? relative(repoRoot, path) : path).replaceAll(
        '\\',
        '/',
    );
    const svelte = /(?:^|\/)node_modules\/(svelte\/src\/.*)$/.exec(id);
    if (svelte) return { id: svelte[1], slice: 'svelte' };
    if (id === 'packages/core/src/app.css?inline') {
        return { id, slice: 'stylesheet' };
    }
    if (id.startsWith('packages/ui/src/')) return { id, slice: 'components' };
    const core =
        /^packages\/core\/src\/lib\/(components|views|renderer|utils|state)\//.exec(
            id,
        );
    const slice = core?.[1] === 'views' ? 'components' : (core?.[1] ?? 'other');
    return { id, slice };
}

export function sizeAttribution(
    repoRoot: string,
    getStylesheetLiteral: () => string | undefined,
): Plugin {
    const reportPath = join(
        repoRoot,
        'packages/core/node_modules/.cache/triiiceratops/size-attribution.json',
    );
    const options = {
        ...elementTerserOptions('iife'),
        // Mangle module-scope names as locals of the enclosing IIFE.
        mangle: { toplevel: true },
    };

    return {
        name: 'triiiceratops:size-attribution',
        apply: 'build',
        enforce: 'post',
        async generateBundle(_options, bundle) {
            // The perf-element build spreads this config and must not report.
            const chunk = bundle['triiiceratops-element.iife.js'];
            if (chunk?.type !== 'chunk') return;
            try {
                rmSync(reportPath, { force: true });
                const sheet = getStylesheetLiteral();
                if (sheet === undefined)
                    throw new Error('Shadow stylesheet unavailable');

                const modules = [];
                for (const [moduleId, module] of Object.entries(
                    chunk.modules,
                )) {
                    const { id, slice } = classifyModule(repoRoot, moduleId);
                    if (slice === 'stylesheet') continue;
                    const { code } = module;
                    const min =
                        code === null
                            ? module.renderedLength
                            : Buffer.byteLength(
                                  await minifyChunk(code, options, id),
                              );
                    modules.push({ id, slice, min });
                }
                const stylesheet = {
                    raw: Buffer.byteLength(sheet),
                    gzip: gzipSync(sheet, { level: 9 }).length,
                };
                mkdirSync(dirname(reportPath), { recursive: true });
                writeFileSync(
                    reportPath,
                    JSON.stringify({ modules, stylesheet }),
                );
            } catch (error) {
                this.warn(`Size attribution unavailable: ${error}`);
            }
        },
    };
}
