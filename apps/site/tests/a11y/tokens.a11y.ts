import { expect, test } from '@playwright/test';

import {
    PRIMARIES,
    SITE_THEME,
    VIEWER_BGS,
} from '../../src/lib/heroConfigurations';
import { BUILDER_PATH } from '../../src/lib/site';
import { chooseTheme, preview, themeRadios } from './helpers/builder';
import {
    SWATCHES,
    THEME,
    expectApplied,
    heroPanel,
    holdHero,
} from './helpers/hero';
import { MODES, openSite, ready, settled } from './helpers/site';
import { expectTokensPass, tokenFailures } from './helpers/tokens';

const SWATCH_COMBINATIONS = SWATCHES.reduce<string[][]>(
    (combinations, knob) =>
        combinations.flatMap((combination) =>
            knob.values.map((value) => [...combination, value]),
        ),
    [[]],
);

function followsSite(theme: string, combination: readonly string[]): boolean {
    return (
        theme === SITE_THEME ||
        combination.some((value) => value.includes('var('))
    );
}

test('the hero offers the whole theme × primary × viewerBg matrix', () => {
    expect(THEME.values.length).toBeGreaterThan(1);
    expect(PRIMARIES.length).toBeGreaterThan(1);
    expect(VIEWER_BGS.length).toBeGreaterThan(1);
    expect(SWATCH_COMBINATIONS).toHaveLength(
        PRIMARIES.length * VIEWER_BGS.length,
    );
});

for (const mode of MODES) {
    for (const theme of THEME.values) {
        const combinations = SWATCH_COMBINATIONS.filter(
            (combination) =>
                mode === 'light' || followsSite(theme, combination),
        );

        test(`hero theme ${theme} × ${combinations.length} swatch combinations hold the token pairings (site ${mode})`, async ({
            page,
        }) => {
            test.slow();
            expect(combinations).not.toHaveLength(0);
            await openSite(page, '/', mode);
            const viewer = await holdHero(page);
            await ready(page);
            const panel = heroPanel(page);
            await panel.turn(THEME, theme);

            const failed: string[] = [];
            for (const combination of combinations) {
                for (const [at, knob] of SWATCHES.entries()) {
                    await panel.turn(knob, combination[at]);
                }
                await expectApplied(viewer, panel.settings);
                await settled(page);

                const failures = await tokenFailures(viewer);
                if (failures.length === 0) continue;
                const chosen = SWATCHES.map(
                    (knob, at) => `${knob.path}=${combination[at]}`,
                ).join(' ');
                failed.push(`${chosen}\n${failures.join('\n')}`);
            }

            expect(
                failed.length,
                `hero theme=${theme} (site ${mode}): ${failed.length} of ${combinations.length} swatch combinations put a token pairing below WCAG AA\n${failed.join('\n')}`,
            ).toBe(0);
        });
    }
}

test('every builder theme holds the token pairings', async ({ page }) => {
    await openSite(page, BUILDER_PATH, 'light');
    await ready(page);

    const radios = await (await themeRadios(page)).all();
    expect(radios.length).toBeGreaterThan(1);
    for (const radio of radios) {
        const theme = await chooseTheme(page, radio);
        await expectTokensPass(preview(page), `builder theme=${theme}`);
    }
});
