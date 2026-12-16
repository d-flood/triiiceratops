import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { RUNTIME_MARKER, checkPluginDist } from './pluginDistCheck';

const RUNTIME = `function e(){throw new Error("https://svelte.dev/e/${RUNTIME_MARKER}")}`;

let packageDir: string;

function writeDist(files: Record<string, string>): void {
    for (const [name, text] of Object.entries(files)) {
        const path = join(packageDir, 'dist', name);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text);
    }
}

function writeManifest(manifest: object): void {
    writeFileSync(join(packageDir, 'package.json'), JSON.stringify(manifest));
}

beforeEach(() => {
    packageDir = mkdtempSync(join(tmpdir(), 'plugin-dist-'));
    writeManifest({});
});

afterEach(() => {
    rmSync(packageDir, { recursive: true, force: true });
});

describe('checkPluginDist', () => {
    it('passes builds with no Svelte in them', () => {
        writeDist({
            'index.js': 'import{h}from"triiiceratops/ui";export const a=h;',
            'iife.js': '(function(){})();',
        });
        expect(checkPluginDist(packageDir)).toEqual([]);
    });

    it('fails any build that bundles or imports Svelte, even on demand', () => {
        writeDist({
            'index.js': `${RUNTIME}export const a=1;`,
            'iife.js': 'import{mount}from"svelte";',
            'chunks/a.js': 'export const m=()=>import("svelte");',
        });
        expect(checkPluginDist(packageDir)).toEqual([
            'chunks/a.js imports Svelte',
            'iife.js imports Svelte',
            'index.js bundles Svelte',
        ]);
    });

    it('lets only a svelte-condition import target import the host Svelte', () => {
        writeManifest({
            imports: {
                '#mount': {
                    svelte: './dist/mount.js',
                    default: './dist/noMount.js',
                },
            },
        });
        writeDist({
            'index.js': 'export const m=()=>import("#mount");',
            'mount.js': 'import{mount}from"svelte";export{mount};',
            'noMount.js': 'import{mount}from"svelte";export{mount};',
        });
        expect(checkPluginDist(packageDir)).toEqual([
            'noMount.js imports Svelte',
        ]);
    });

    it('fails a svelte-condition import target that bundles Svelte', () => {
        writeManifest({ imports: { '#mount': { svelte: './dist/mount.js' } } });
        writeDist({ 'mount.js': `${RUNTIME}export const a=1;` });
        expect(checkPluginDist(packageDir)).toEqual([
            'mount.js bundles Svelte',
        ]);
    });
});
