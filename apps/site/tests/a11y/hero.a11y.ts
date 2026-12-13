import { expect, test } from '@playwright/test';

import {
    ALL_KNOBS,
    SITE_THEME,
    type HeroSettings,
    type Knob,
} from '../../src/lib/heroConfigurations';
import { expectAxeClean } from './helpers/axe';
import {
    PLAIN_KNOBS,
    SWATCHES,
    THEME,
    expectApplied,
    heroPanel,
    holdHero,
} from './helpers/hero';
import {
    MODES,
    PHONE,
    TOOLBAR_OPEN,
    VIEWER,
    expectShown,
    openPanels,
    openSite,
    ready,
    setFlyout,
    settled,
} from './helpers/site';

/*
 * In the desktop's side columns axe cannot resolve the ground behind
 * translucent text and leaves its contrast undecided; in the phone's band it can.
 */
const WIDTHS = [
    { name: 'desktop', viewport: undefined },
    { name: 'phone', viewport: PHONE },
];

for (const theme of THEME.values) {
    for (const mode of theme === SITE_THEME ? MODES : MODES.slice(0, 1)) {
        for (const { name, viewport } of WIDTHS) {
            test(`hero theme ${theme} is axe-clean with panels and a menu open (site ${mode}, ${name})`, async ({
                page,
            }) => {
                if (viewport) await page.setViewportSize(viewport);
                await openSite(page, '/', mode);
                const viewer = await holdHero(page);
                await ready(page);

                const panel = heroPanel(page);
                await panel.turn(THEME, theme);
                await expectApplied(viewer, panel.settings);
                await openPanels(viewer);
                await settled(page);
                await expectAxeClean(
                    page,
                    `hero theme=${theme}, panels open (site ${mode}, ${name})`,
                    VIEWER,
                );

                await setFlyout(viewer, true);
                await settled(page);
                await expectAxeClean(
                    page,
                    `hero theme=${theme}, viewing-mode menu open (site ${mode}, ${name})`,
                    VIEWER,
                );
            });
        }
    }
}

for (const mode of MODES) {
    test(`every hero swatch is axe-clean with panels open (site ${mode})`, async ({
        page,
    }) => {
        await openSite(page, '/', mode);
        const viewer = await holdHero(page);
        await ready(page);
        await openPanels(viewer);
        const panel = heroPanel(page);

        const rounds = Math.max(...SWATCHES.map((knob) => knob.values.length));
        expect(rounds).toBeGreaterThan(1);
        for (let round = 0; round < rounds; round++) {
            const chosen: string[] = [];
            for (const knob of SWATCHES) {
                const value = knob.values[round % knob.values.length];
                await panel.turn(knob, value);
                chosen.push(`${knob.path}=${value}`);
            }
            await expectApplied(viewer, panel.settings);
            await settled(page);
            await expectAxeClean(
                page,
                `hero ${chosen.join(' ')} (site ${mode})`,
                VIEWER,
            );
        }
    });
}

/** A knob can be inert until another is moved, e.g. the gallery's dock while the gallery is closed. */
async function enliven(
    panel: ReturnType<typeof heroPanel>,
    knob: Knob,
): Promise<void> {
    const inert = (settings: HeroSettings) =>
        knob.inert?.(settings) !== undefined;
    if (!inert(panel.settings)) return;
    for (const other of ALL_KNOBS) {
        for (const value of other.values) {
            if (!inert(other.write(panel.settings, value))) {
                await panel.turn(other, value);
                return;
            }
        }
    }
    throw new Error(`no single knob makes ${knob.path} live`);
}

function openToolbarAt({ config }: HeroSettings): string {
    const { side = 'left', anchor = 'center' } = config.toolbar ?? {};
    const root = anchor === 'top' ? `.top-${side}` : `.${side}.side`;
    return `.toolbar-root${root} > ${TOOLBAR_OPEN}`;
}

for (const knob of PLAIN_KNOBS) {
    test(`hero ${knob.path}: every value is axe-clean`, async ({ page }) => {
        await openSite(page, '/', 'light');
        const viewer = await holdHero(page);
        await ready(page);
        const panel = heroPanel(page);
        await enliven(panel, knob);

        for (const value of knob.values) {
            await panel.turn(knob, value);
            await settled(page);
            if (knob.path.startsWith('toolbar.')) {
                const handle = viewer.getByRole('button', {
                    name: 'Open Menu',
                });
                if (await handle.isVisible()) await handle.click();
                await settled(page);
                await expectShown(viewer, openToolbarAt(panel.settings));
            }
            await expectAxeClean(page, `hero ${knob.path}=${value}`, VIEWER);
        }
    });
}
