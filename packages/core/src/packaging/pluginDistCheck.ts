/*
 * A first-party plugin's builds must neither bundle nor import Svelte: a bare
 * `svelte` specifier fails the host's build wherever the optional peer is not
 * installed. The one exception is a module the manifest's `imports` selects
 * under the `svelte` condition, which only a Svelte host resolves; it may
 * import the host's Svelte but still not bundle one.
 *
 * Run from a plugin's package directory: `node ../core/src/packaging/pluginDistCheck.ts`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RUNTIME_MARKER = 'effect_update_depth_exceeded';

const SVELTE_IMPORT =
    /(?:\bfrom\s*|\bimport\s*\(?\s*)["']svelte(?:\/[^"']*)?["']/;

function jsFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true, recursive: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();
}

function svelteConditionTargets(packageDir: string): Set<string> {
    const manifest = JSON.parse(
        readFileSync(join(packageDir, 'package.json'), 'utf8'),
    );
    return new Set(
        Object.values<Record<string, string>>(manifest.imports ?? {}).flatMap(
            (target) =>
                typeof target.svelte === 'string'
                    ? [target.svelte.replace(/^\.\/dist\//, '')]
                    : [],
        ),
    );
}

/** Every problem with a built plugin's `dist/`; empty when it is clean. */
export function checkPluginDist(packageDir: string): string[] {
    const dist = join(packageDir, 'dist');
    const svelteOnly = svelteConditionTargets(packageDir);
    const problems: string[] = [];
    for (const path of jsFiles(dist)) {
        const name = relative(dist, path).split('\\').join('/');
        const text = readFileSync(path, 'utf8');
        if (text.includes(RUNTIME_MARKER)) {
            problems.push(`${name} bundles Svelte`);
        } else if (!svelteOnly.has(name) && SVELTE_IMPORT.test(text)) {
            problems.push(`${name} imports Svelte`);
        }
    }
    return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const problems = checkPluginDist(process.cwd());
    if (problems.length > 0) {
        throw new Error(
            `Plugin dist check failed:\n${problems.map((p) => `- ${p}`).join('\n')}`,
        );
    }
    console.log('plugin-dist: ok');
}
