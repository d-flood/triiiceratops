import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';

import { classifyModule, sizeAttribution } from './sizeAttribution';

describe('classifyModule', () => {
    const repoRoot = resolve('fixture');

    it.each([
        ['node_modules/svelte/src/index.js', 'svelte/src/index.js', 'svelte'],
        [
            'node_modules/.pnpm/svelte@5.0.0/node_modules/svelte/src/runtime.js',
            'svelte/src/runtime.js',
            'svelte',
        ],
        ['packages/core/src/lib/components/Viewer.svelte', null, 'components'],
        ['packages/ui/src/Button.svelte', null, 'components'],
        ['packages/core/src/lib/renderer/tiles.ts', null, 'renderer'],
        ['packages/core/src/lib/utils/image.ts', null, 'utils'],
        ['packages/core/src/lib/state/view.svelte.ts', null, 'state'],
        ['packages/core/src/app.css?inline', null, 'stylesheet'],
        ['packages/core/src/app.css', null, 'other'],
        ['node_modules/another/src/svelte/src/index.js', null, 'other'],
    ])('classifies %s', (path, id, slice) => {
        expect(classifyModule(repoRoot, join(repoRoot, path))).toEqual({
            id: id ?? path,
            slice,
        });
    });

    it('keeps virtual IDs readable', () => {
        expect(classifyModule(repoRoot, '\0commonjsHelpers.js')).toEqual({
            id: 'commonjsHelpers.js',
            slice: 'other',
        });
    });
});

type GenerateBundle = (
    this: { warn: (message: string) => void },
    options: object,
    bundle: object,
) => Promise<void>;

it('reports rendered JavaScript and measures the joined stylesheet separately', async () => {
    const root = mkdtempSync(join(tmpdir(), 'size-attribution-'));
    const reportPath = join(
        root,
        'packages/core/node_modules/.cache/triiiceratops/size-attribution.json',
    );
    const sheet = '.a{content:"é"}.b{display:none}';
    let literal: string | undefined = sheet;
    const plugin = sizeAttribution(root, () => literal);
    const generate = plugin.generateBundle as unknown as GenerateBundle;
    const context = { warn: vi.fn() };
    const bundle = {
        'asset.svg': { type: 'asset' },
        'triiiceratops-element.iife.js': {
            type: 'chunk',
            modules: {
                [join(root, 'packages/core/src/lib/utils/value.ts')]: {
                    code: 'globalThis.value = "é";',
                    renderedLength: 100,
                },
                [join(root, 'packages/core/src/lib/state/missing.ts')]: {
                    code: null,
                    renderedLength: 12,
                },
                [join(root, 'packages/core/src/app.css?inline')]: {
                    code: 'skipped!',
                    renderedLength: 100,
                },
            },
        },
    };
    try {
        await generate.call(context, {}, bundle);
        expect(context.warn).not.toHaveBeenCalled();
        expect(JSON.parse(readFileSync(reportPath, 'utf8'))).toEqual({
            modules: [
                {
                    id: 'packages/core/src/lib/utils/value.ts',
                    slice: 'utils',
                    min: Buffer.byteLength('globalThis.value="é";'),
                },
                {
                    id: 'packages/core/src/lib/state/missing.ts',
                    slice: 'state',
                    min: 12,
                },
            ],
            stylesheet: {
                raw: Buffer.byteLength(sheet),
                gzip: gzipSync(sheet, { level: 9 }).length,
            },
        });

        await generate.call(
            context,
            {},
            { 'triiiceratops-perf-element.iife.js': { type: 'chunk' } },
        );
        expect(existsSync(reportPath)).toBe(true);

        literal = undefined;
        await generate.call(context, {}, bundle);
        expect(context.warn).toHaveBeenCalledWith(
            expect.stringContaining('Shadow stylesheet unavailable'),
        );
        expect(existsSync(reportPath)).toBe(false);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});
