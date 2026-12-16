import { expect, type Locator, type Page } from '@playwright/test';

import { VIEWER, settled } from './site';

export function preview(page: Page): Locator {
    return page.locator(`.pv__live ${VIEWER}`);
}

export async function reach(page: Page, control: Locator): Promise<void> {
    const pane = await control.evaluate(
        (element) => element.closest('[role="tabpanel"]')?.id,
    );
    await page.locator(`[role="tab"][aria-controls="${pane}"]`).click();
    await expect(control).toBeVisible();
}

/** Read off the page: the module declaring the builder's themes imports JSON in a form Node refuses. */
export async function themeRadios(page: Page): Promise<Locator> {
    await reach(page, page.locator('[id^="tok-"]').first());
    const radios = page
        .getByRole('group', { name: 'Start from a theme' })
        .getByRole('radio');
    await expect(radios.first()).toBeVisible();
    return radios;
}

export async function chooseTheme(page: Page, radio: Locator): Promise<string> {
    const theme = (await radio.getAttribute('value')) ?? '';
    await radio.check();
    await expect(preview(page).locator('.viewer-root')).toHaveAttribute(
        'data-theme',
        theme,
    );
    await settled(page);
    return theme;
}
