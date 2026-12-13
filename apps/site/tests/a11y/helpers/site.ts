import {
    expect,
    type Locator,
    type Page,
    type Request,
} from '@playwright/test';

import {
    THEME_ATTRIBUTE,
    THEME_STORAGE_KEY,
    type Theme,
} from '../../../src/lib/theme';
import { expectAxeClean } from './axe';
import { serveRemote } from './remote';
import { expectTokensPass } from './tokens';

export const MODES: readonly Theme[] = ['light', 'dark'];

export const VIEWER = 'triiiceratops-viewer';

export const PHONE = { width: 390, height: 844 };

/** Drawn only once a manifest has loaded and its canvas has a renderer. */
export const SURFACE = '[data-testid="canvas-renderer-surface"]';

export const TOOLBAR_OPEN = '.toolbar-shell:not([class*="closed"])';

export const PANEL_CONTENT = {
    gallery: '.gallery-root .thumb-item',
    information: '.tri-panel[data-panel-id="metadata"]',
    structures: '.tri-panel[data-panel-id="structures"] .label-btn',
    annotations:
        '.tri-panel[data-panel-id="annotations"] [data-annotation-row]',
    search: '.tri-panel[data-panel-id="search"] [data-canvas-index]',
    collection: '.tri-panel[data-panel-id="collection"] .item',
} as const;

export const PLUGIN_TARGETS: Record<string, (id: string) => string> = {
    panel: (id) => `[data-panel-id="${id}:panel"]`,
    flyout: (id) => `[data-flyout-panel].open[id$="-${id}"]`,
};

export function pluginUi(id: string): string {
    return Object.values(PLUGIN_TARGETS)
        .map((target) => target(id))
        .join(', ');
}

export function menuToggle(viewer: Locator, menu: string): Locator {
    return viewer.locator(
        menu === 'captions'
            ? '[data-testid="transport-tracks"]'
            : `[aria-controls="tri-flyout-${menu}"]`,
    );
}

/** Any visible match will do: the viewer keeps hidden twins of some parts. */
export async function expectShown(
    viewer: Locator,
    selector: string,
): Promise<void> {
    await expect(
        viewer.locator(selector).filter({ visible: true }).first(),
        `${selector} is on screen`,
    ).toBeVisible({ timeout: 30_000 });
}

export async function expectLoaded(page: Page): Promise<void> {
    for (const viewer of await page.locator(VIEWER).all()) {
        await expectShown(viewer, SURFACE);
    }
}

const inFlight = new WeakMap<Page, Set<Request>>();

export async function openPage(
    page: Page,
    path: string,
    scheme: Theme,
    documents?: Record<string, unknown>,
): Promise<void> {
    const requests = new Set<Request>();
    inFlight.set(page, requests);
    page.on('request', (request) => {
        // A media stream holds its connection open long after the chrome is drawn.
        if (request.resourceType() !== 'media') requests.add(request);
    });
    page.on('requestfinished', (request) => requests.delete(request));
    page.on('requestfailed', (request) => requests.delete(request));

    await serveRemote(page, documents);
    await page.emulateMedia({ colorScheme: scheme });
    const response = await page.goto(path);
    expect(response?.ok(), `${path} is published`).toBe(true);
    await page.evaluate(() => document.fonts.ready);
}

export async function openSite(
    page: Page,
    path: string,
    mode: Theme,
    documents?: Record<string, unknown>,
): Promise<void> {
    await page.addInitScript(
        ([key, value]) => localStorage.setItem(key, value),
        [THEME_STORAGE_KEY, mode],
    );
    await openPage(page, path, mode, documents);
    await expect(page.locator('html')).toHaveAttribute(THEME_ATTRIBUTE, mode);
}

function paint(page: Page): Promise<string> {
    return page.evaluate(() => {
        const parts: string[] = [];
        const walk = (root: Document | ShadowRoot) => {
            for (const element of root.querySelectorAll('*')) {
                const style = getComputedStyle(element);
                parts.push(
                    `${style.color}|${style.backgroundColor}|${style.borderColor}`,
                );
                if (element.matches('.viewer-root')) {
                    for (const { name, value } of element.attributes) {
                        parts.push(`${name}=${value}`);
                    }
                }
                if (element.shadowRoot) walk(element.shadowRoot);
            }
        };
        walk(document);
        return parts.join(';');
    });
}

const STABLE_READS = 3;

/** Stillness also holds before a change starts: assert the change itself first. */
export async function settled(page: Page): Promise<void> {
    const requests = inFlight.get(page);
    let previous: string | undefined;
    let held = 0;
    await expect
        .poll(
            async () => {
                const current = await paint(page);
                held = current === previous ? held + 1 : 0;
                previous = current;
                return requests?.size === 0 && held >= STABLE_READS;
            },
            { intervals: [50, 100], timeout: 30_000 },
        )
        .toBe(true);
}

export async function ready(page: Page): Promise<void> {
    for (const viewer of await page.locator(VIEWER).all()) {
        // Embeds below the fold mount only once they are scrolled near.
        await viewer.scrollIntoViewIfNeeded();
        await expect(viewer.locator('.viewer-root')).toBeAttached({
            timeout: 30_000,
        });
    }
    await settled(page);
}

export async function expectPageClean(
    page: Page,
    state: string,
): Promise<void> {
    await expectAxeClean(page, state);
    for (const viewer of await page.locator(VIEWER).all()) {
        await expectTokensPass(viewer, state);
    }
}

export async function openPanels(viewer: Locator): Promise<void> {
    await viewer.getByRole('button', { name: 'Open Menu' }).click();
    for (const [name, panel] of [
        ['Toggle Information', PANEL_CONTENT.information],
        ['Toggle Search', '.tri-panel[data-panel-id="search"]'],
    ]) {
        const toggle = viewer.getByRole('button', { name, exact: true });
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', 'true');
        await expectShown(viewer, panel);
    }
}

export async function setFlyout(viewer: Locator, open: boolean): Promise<void> {
    const toggle = viewer.getByRole('button', {
        name: 'Viewing Mode',
        exact: true,
    });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', String(open));
    if (open) await expectShown(viewer, '#tri-flyout-viewing-mode.open');
}
