import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, it, expect } from 'vitest';
// The contrast logic lives in the CLI script so `node scripts/check-contrast.ts`
// (CI) and this test (pnpm test) share one source of truth for the color math,
// theme parsing, and documented token pairings.
import {
    checkAllThemes,
    THEMES,
    PAIRINGS,
    type ContrastResult,
} from '../../../scripts/check-contrast';

describe('theme token contrast (WCAG 2.2 AA)', () => {
    const results = checkAllThemes();

    it('gates the baseline focus ring on every surface a control sits on', () => {
        const base = readFileSync(
            resolve(
                dirname(fileURLToPath(import.meta.url)),
                '../../styles/base.css',
            ),
            'utf8',
        );
        const ring =
            /:focus-visible \{\s*outline: 2px solid var\((--[\w-]+)\)/.exec(
                base,
            )?.[1];
        for (const bg of [
            '--tri-viewer-bg',
            '--tri-toolbar-bg',
            '--tri-panel-bg',
            '--tri-gallery-bg',
            '--tri-input-bg',
            '--tri-metadata-panel-bg',
            '--tri-annotations-panel-bg',
            '--tri-search-panel-bg',
            '--tri-structures-panel-bg',
            '--tri-collection-panel-bg',
        ]) {
            const gate = PAIRINGS.find((p) => p.fg === ring && p.bg === bg);
            expect(gate?.min, `${ring} on ${bg}`).toBeGreaterThanOrEqual(3);
        }
    });

    it('checks every documented pairing in all four themes', () => {
        expect(results).toHaveLength(THEMES.length * PAIRINGS.length);
    });

    for (const theme of THEMES) {
        describe(`theme: ${theme}`, () => {
            const themeResults = results.filter(
                (r: ContrastResult) => r.theme === theme,
            );
            for (const r of themeResults) {
                it(`${r.fg} on ${r.bg} meets AA (${r.min}:1)`, () => {
                    expect(
                        r.ratio,
                        `${theme}: ${r.fg} on ${r.bg} = ${r.ratio}, need ${r.min}`,
                    ).toBeGreaterThanOrEqual(r.min);
                });
            }
        });
    }
});
