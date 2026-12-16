import { expect, test } from '@playwright/test';

import { BUILDER_PATH } from '../../src/lib/site';
import { expectAxeClean } from './helpers/axe';
import { chooseTheme, preview, reach, themeRadios } from './helpers/builder';
import {
    VIEWER,
    expectShown,
    openPanels,
    openSite,
    ready,
    setFlyout,
    settled,
} from './helpers/site';
import { TOKENS, resolved, tokenFailures } from './helpers/tokens';

const COLOUR_CATEGORIES: Record<string, number> = {
    palette: 10,
    surface: 6,
    content: 5,
    panel: 10,
    annotation: 2,
};

// The annotation category also carries three measures.
const COLOURS = TOKENS.filter(
    ({ name, category, themeConfigKey }) =>
        themeConfigKey !== null &&
        category in COLOUR_CATEGORIES &&
        !/-(opacity|size|width)$/.test(name),
);

test('every colour token the builder edits is under contract', () => {
    const counted: Record<string, number> = {};
    for (const { category } of COLOURS) {
        counted[category] = (counted[category] ?? 0) + 1;
    }
    expect(counted).toEqual(COLOUR_CATEGORIES);
});

type Palette = {
    surface: string;
    content: string;
    fill: string;
    fillContent: string;
    line: string;
};

/** Each palette is the opposite of the theme it is laid over, so a colour the chrome takes from anywhere but a token shows. */
const CONTRACTS: readonly { base: string; palette: Palette }[] = [
    {
        base: 'light',
        palette: {
            surface: '#1b1f3b',
            content: '#f2efe9',
            fill: '#ffd166',
            fillContent: '#1b1f3b',
            line: '#9aa0c3',
        },
    },
    {
        base: 'dark',
        palette: {
            surface: '#fdf6e3',
            content: '#2b2140',
            fill: '#5a189a',
            fillContent: '#ffffff',
            line: '#6c5f7d',
        },
    },
];

function colourFor(name: string, palette: Palette): string {
    if (name.endsWith('-bg')) return palette.surface;
    if (name.startsWith('--tri-color-')) {
        return name.endsWith('-content') ? palette.fillContent : palette.fill;
    }
    if (name.endsWith('content')) return palette.content;
    return palette.line;
}

for (const { base, palette } of CONTRACTS) {
    test(`a complete AA palette foreign to ${base} yields an axe-clean viewer`, async ({
        page,
    }) => {
        await openSite(page, BUILDER_PATH, 'light');
        await ready(page);
        const viewer = preview(page);

        const radios = await themeRadios(page);
        await chooseTheme(page, radios.and(page.locator(`[value="${base}"]`)));

        for (const { name, themeConfigKey } of COLOURS) {
            const input = page.locator(`#tok-${themeConfigKey}`);
            await reach(page, input);
            await input.fill(colourFor(name, palette));
        }
        const gallery = page.locator('#cfg-gallery-open');
        await reach(page, gallery);
        await gallery.check();
        await expectShown(viewer, '.gallery-root');
        await openPanels(viewer);

        const painted = async (colour: (name: string) => string) => {
            const colours = await resolved(
                viewer,
                COLOURS.map(({ name }) => colour(name)),
            );
            return COLOURS.map(({ name }, at) => [name, colours[at]]);
        };
        await expect
            .poll(() => painted((name) => `var(${name})`), {
                message: 'every colour token takes the palette',
            })
            .toEqual(await painted((name) => colourFor(name, palette)));
        await settled(page);
        expect(
            await tokenFailures(viewer),
            'the palette under test must itself satisfy every pairing',
        ).toEqual([]);

        await expectAxeClean(
            page,
            `foreign palette over ${base}, panels and gallery open`,
            VIEWER,
        );

        await setFlyout(viewer, true);
        await settled(page);
        await expectAxeClean(
            page,
            `foreign palette over ${base}, viewing-mode menu open`,
            VIEWER,
        );
    });
}
