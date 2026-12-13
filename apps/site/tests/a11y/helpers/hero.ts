import { expect, type Locator, type Page } from '@playwright/test';

import {
    ALL_KNOBS,
    HERO_START,
    SITE_THEME,
    THEME_KNOBS,
    type HeroSettings,
    type Knob,
} from '../../../src/lib/heroConfigurations';
import { VIEWER } from './site';
import { TOKENS, resolved } from './tokens';

export const [THEME, ...SWATCHES] = THEME_KNOBS.filter(
    (knob) => knob.path === 'theme' || knob.kind === 'swatches',
);

export const PLAIN_KNOBS = ALL_KNOBS.filter(
    (knob) => knob !== THEME && !SWATCHES.includes(knob),
);

function tokenOf(knob: Knob): string {
    const key = knob.path.split('.').pop();
    const token = TOKENS.find(({ themeConfigKey }) => themeConfigKey === key);
    if (!token) throw new Error(`no CSS token carries ${knob.path}`);
    return `var(${token.name})`;
}

export async function expectApplied(
    viewer: Locator,
    settings: HeroSettings,
): Promise<void> {
    const root = viewer.locator('.viewer-root');
    if (settings.theme === SITE_THEME) {
        await expect(root).not.toHaveAttribute('data-theme');
    } else {
        await expect(root).toHaveAttribute('data-theme', settings.theme);
    }

    const chosen = await resolved(
        viewer,
        SWATCHES.map((knob) => knob.read(settings)),
    );
    expect(chosen, 'every swatch is a colour').not.toContain(null);
    await expect
        .poll(() => resolved(viewer, SWATCHES.map(tokenOf)), {
            message: 'the viewer paints the swatches the panel chose',
        })
        .toEqual(chosen);
}

export async function holdHero(page: Page): Promise<Locator> {
    const viewer = page.getByRole('group', { name: 'Live viewer' });
    await expect(viewer.locator('.viewer-root')).toBeAttached({
        timeout: 30_000,
    });

    // Only a hydrated, cycling hero offers "Pause": the prerendered markup says "Play".
    await page.getByRole('button', { name: 'Pause examples' }).click();
    await expect(
        page.getByRole('button', { name: 'Play examples' }),
    ).toBeVisible();

    // The cycle may have advanced before the pause landed; only its first step is `HERO_START`.
    const first = page.locator('.hp__dot').first();
    const back = page.getByRole('button', { name: 'Previous example' });
    while (
        !(await first.evaluate((dot) => dot.classList.contains('hp__dot--now')))
    ) {
        await back.click();
    }

    return viewer.locator(VIEWER);
}

export function heroPanel(page: Page) {
    let settings: HeroSettings = HERO_START;

    return {
        async turn(knob: Knob, value: string): Promise<void> {
            if (knob.read(settings) === value) return;
            await page
                .getByRole('radiogroup', { name: knob.path, exact: true })
                .locator(`input[value="${value}"]`)
                .check();
            settings = knob.write(settings, value);
        },
        get settings() {
            return settings;
        },
    };
}
