import { expect, test, type Locator, type Page } from '@playwright/test';

import { BUILDER_PLUGINS } from '../../src/lib/builder/plugins';
import {
    CONTROL_GROUPS,
    PLUGIN_UI_CONTROLS,
    type BuilderControl,
} from '../../src/lib/builder/surface';
import { BUILDER_PATH } from '../../src/lib/site';
import { expectAxeClean } from './helpers/axe';
import { chooseTheme, preview, reach, themeRadios } from './helpers/builder';
import {
    PLUGIN_TARGETS,
    TOOLBAR_OPEN,
    VIEWER,
    expectShown,
    menuToggle,
    openPanels,
    openSite,
    pluginUi,
    ready,
    setFlyout,
    settled,
} from './helpers/site';

/** Wide enough for the preview to dock panels at its sides, where their position shows. */
const WIDE = { width: 1600, height: 900 };

const SECTIONS: Record<string, string> = {
    gallery: '.gallery-root',
    search: '.tri-panel[data-panel-id="search"]',
    annotations: '.tri-panel[data-panel-id="annotations"]',
    information: '.tri-panel[data-panel-id="metadata"]',
    structures: '.tri-panel[data-panel-id="structures"]',
    collection: '.tri-panel[data-panel-id="collection"]',
};

/** The preview holds one manifest, and the viewer opens this panel only inside a collection. */
const NEVER_SHOWN = [SECTIONS.collection];

const DOCKS: Record<string, string> = {
    left: '.side-col-left',
    right: '.side-col-right',
    bottom: '.plugin-bottom',
    overlay: '.plugin-overlay',
};

type Setting = readonly [path: readonly string[], value: string | boolean];

const TOOLBAR: Setting = [['toolbarOpen'], true];

/** The viewing-mode menu offers page pairing only in a two-page spread. */
const PAIRING = '#tri-flyout-viewing-mode.open [role="menuitemcheckbox"]';

const SPREAD: readonly Setting[] = [
    TOOLBAR,
    [['viewingMode'], 'paged'],
    [['openMenu'], 'viewing-mode'],
];

/** The preview's manifest has one sequence, one language and no captions. */
const NO_MENU = ['sequence', 'locale', 'captions'];

function effect(path: readonly string[]): {
    needs: Setting[];
    shows?: string;
} {
    const [head, key] = path;
    if (head === 'plugins') {
        const [, id, option] = path;
        const open: Setting = [['plugins', id, 'open'], true];
        const shows = pluginUi(id);
        if (option === 'visible')
            return { needs: [TOOLBAR], shows: TOOLBAR_OPEN };
        if (option === 'open') return { needs: [], shows };
        if (option === 'target') return { needs: [open], shows };
        return { needs: [open, [['plugins', id, 'target'], 'panel']], shows };
    }
    if (head in SECTIONS && key) {
        return {
            needs: key === 'open' ? [] : [[[head, 'open'], true]],
            shows: SECTIONS[head],
        };
    }
    if (head === 'pagedViewOffset' || head === 'preserveCanvasScale') {
        return { needs: [...SPREAD], shows: PAIRING };
    }
    if (head === 'toolbarOpen') return { needs: [], shows: TOOLBAR_OPEN };
    if (['toolbar', 'showToggle', 'openMenu'].includes(head)) {
        return { needs: [TOOLBAR], shows: TOOLBAR_OPEN };
    }
    if (head === 'leftPanelWidth') {
        return {
            needs: [
                [['information', 'position'], 'left'],
                [['information', 'open'], true],
            ],
            shows: DOCKS.left,
        };
    }
    if (head === 'rightPanelWidth') {
        return { needs: [[['information', 'open'], true]], shows: DOCKS.right };
    }
    return { needs: [] };
}

async function openBuilder(page: Page): Promise<void> {
    await openSite(page, BUILDER_PATH, 'light');
    await ready(page);
}

function field(page: Page, path: readonly string[]) {
    return page.locator(`#cfg-${path.join('-')}`);
}

async function swap(page: Page, [path, value]: Setting): Promise<Setting> {
    const input = field(page, path);
    await reach(page, input);
    if (typeof value === 'boolean') {
        const was = await input.isChecked();
        await input.setChecked(value);
        return [path, was];
    }
    const was = await input.inputValue();
    await input.selectOption(value);
    return [path, was];
}

async function scan(page: Page, state: string): Promise<void> {
    await settled(page);
    await expectAxeClean(page, `builder ${state}`, VIEWER);
}

async function exercise(
    page: Page,
    control: BuilderControl,
    path = control.path,
): Promise<void> {
    const { needs, shows } = effect(path);
    if (control.kind === 'choice' && control.when) {
        needs.unshift([control.when.path, control.when.is]);
    }
    const restore: Setting[] = [];
    for (const setting of needs) restore.unshift(await swap(page, setting));

    const viewer = preview(page);
    const input = field(page, path);
    await reach(page, input);
    const name = path.join('.');
    const shown = async (value: unknown, at = shows) => {
        if (at && NEVER_SHOWN.includes(at)) {
            await expect(viewer.locator(at)).toHaveCount(0);
            return;
        }
        if (at) await expectShown(viewer, at);
        await scan(page, `${name}=${value}`);
    };

    if (control.kind === 'toggle') {
        const was = await input.isChecked();
        await input.setChecked(!was);
        if (name === 'pagedViewOffset') {
            await expect(viewer.locator(PAIRING)).toHaveAttribute(
                'aria-checked',
                String(!was),
            );
        }
        await shown(!was);
        await input.setChecked(was);
    } else if (control.kind === 'choice') {
        const was = await input.inputValue();
        for (const { value } of control.choices) {
            if (value === was) continue;
            await input.selectOption(value);
            if (path.at(-1) === 'position') {
                await shown(value, DOCKS[value]);
            } else if (path.at(-1) === 'target') {
                await shown(value, PLUGIN_TARGETS[value](path[1]));
            } else if (name === 'openMenu') {
                const toggle = menuToggle(viewer, value);
                if (NO_MENU.includes(value)) {
                    await expect(toggle).toHaveCount(0);
                    continue;
                }
                await expect(toggle).toHaveAttribute('aria-expanded', 'true');
                await shown(value);
            } else {
                await shown(value);
            }
        }
        await input.selectOption(was);
    } else if (control.kind === 'pixels' || control.kind === 'count') {
        const was = await input.inputValue();
        for (const value of [control.min, control.max]) {
            await input.fill(String(value));
            await shown(value);
        }
        await input.fill(was);
    }

    for (const setting of restore) await swap(page, setting);
}

type Stop = { name: string; inside: boolean; hidden: string[] };

function focused(page: Page): Promise<Stop> {
    return page.evaluate((host) => {
        let element = document.activeElement;
        while (element?.shadowRoot?.activeElement) {
            element = element.shadowRoot.activeElement;
        }
        const box = element?.getBoundingClientRect();
        const hidden = box?.width && box.height ? [] : ['no box'];
        let inside = false;
        for (let at = element; at; ) {
            if (at.matches(host)) inside = true;
            if (at.hasAttribute('inert')) hidden.push('inert');
            if (getComputedStyle(at).opacity === '0') hidden.push('opacity 0');
            const root = at.getRootNode();
            at =
                at.parentElement ??
                (root instanceof ShadowRoot ? root.host : null);
        }
        const name =
            element?.getAttribute('aria-label') ?? element?.tagName ?? '';
        return { name, inside, hidden };
    }, VIEWER);
}

const MOST_STOPS = 100;

async function tabStops(page: Page, from: Locator): Promise<Stop[]> {
    await from.focus();
    for (let presses = 0; (await focused(page)).inside; presses++) {
        expect(presses, 'Shift+Tab leaves the viewer').toBeLessThan(MOST_STOPS);
        await page.keyboard.press('Shift+Tab');
    }
    const stops: Stop[] = [];
    for (;;) {
        await page.keyboard.press('Tab');
        const stop = await focused(page);
        if (!stop.inside) return stops;
        stops.push(stop);
        expect(stops.length, 'Tab leaves the viewer').toBeLessThan(MOST_STOPS);
    }
}

test('every builder theme is axe-clean with panels and a menu open', async ({
    page,
}) => {
    await openBuilder(page);
    const viewer = preview(page);
    await openPanels(viewer);

    const radios = await (await themeRadios(page)).all();
    expect(radios.length).toBeGreaterThan(1);
    for (const radio of radios) {
        const theme = await chooseTheme(page, radio);
        await expectAxeClean(
            page,
            `builder theme=${theme}, panels open`,
            VIEWER,
        );

        await setFlyout(viewer, true);
        await scan(page, `theme=${theme}, viewing-mode menu open`);
        await setFlyout(viewer, false);
    }
});

test.describe('controls', () => {
    test.use({ viewport: WIDE });

    for (const group of CONTROL_GROUPS) {
        test(`builder ${group.title}: the tab and every value it offers are axe-clean`, async ({
            page,
        }) => {
            test.slow();
            await openBuilder(page);
            const controls = group.blocks.flatMap((block) => block.controls);
            await reach(page, field(page, controls[0].path));
            await expectAxeClean(page, `builder ${group.title} tab`);

            for (const control of controls) await exercise(page, control);
        });
    }

    for (const controls of ['split', 'unified']) {
        test(`builder controls=${controls}: a closed toolbar leaves no hidden Tab stop and is axe-clean`, async ({
            page,
        }) => {
            await openBuilder(page);
            await swap(page, [['controls'], controls]);
            const viewer = preview(page);
            await expect(
                viewer.locator('.toolbar-shell[class*="closed"]'),
            ).toBeAttached();
            await settled(page);

            const handle = viewer.getByRole('button', { name: 'Open Menu' });
            const stops = await tabStops(page, handle);
            expect(stops.map(({ name }) => name)).toContain('Open Menu');
            expect(
                stops.filter(({ hidden }) => hidden.length > 0),
                'every Tab stop in the viewer is on screen',
            ).toEqual([]);
            await scan(page, `controls=${controls}, toolbar closed`);
        });
    }

    test('builder plugins: the tab, each plugin open and every panel option are axe-clean', async ({
        page,
    }) => {
        test.slow();
        await openBuilder(page);
        const [first] = BUILDER_PLUGINS;
        await reach(page, page.locator(`#plug-${first.id}`));
        await expectAxeClean(page, 'builder Plugins tab');

        const opening = PLUGIN_UI_CONTROLS.filter(
            ({ path }) => path.join() === 'open',
        );
        expect(opening).toHaveLength(1);
        for (const plugin of BUILDER_PLUGINS) {
            const chosen = page.locator(`#plug-${plugin.id}`);
            await reach(page, chosen);
            await chosen.check();
            for (const control of plugin === first
                ? PLUGIN_UI_CONTROLS
                : opening) {
                await exercise(page, control, [
                    'plugins',
                    plugin.id,
                    ...control.path,
                ]);
            }
            await reach(page, chosen);
            await chosen.uncheck();
        }
    });
});

test('builder theme tabs: each pane, and its sliders at both ends, are axe-clean', async ({
    page,
}) => {
    test.slow();
    await openBuilder(page);
    await themeRadios(page);

    const panes = page
        .getByRole('tabpanel', { includeHidden: true })
        .filter({ has: page.locator('[id^="tok-"]') });
    for (const pane of await panes.all()) {
        const tab = page.locator(
            `#${await pane.getAttribute('aria-labelledby')}`,
        );
        await tab.click();
        const title = (await tab.innerText()).trim();
        await expectAxeClean(page, `builder ${title} tab`);

        const sliders = await pane.locator('input[type="range"]').all();
        if (sliders.length === 0) continue;
        for (const end of ['min', 'max']) {
            for (const slider of sliders) {
                await slider.fill((await slider.getAttribute(end)) ?? '');
            }
            await scan(page, `${title} sliders at ${end}`);
        }
    }
});
