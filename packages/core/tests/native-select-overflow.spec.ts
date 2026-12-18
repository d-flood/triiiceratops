import { test, expect } from '@playwright/test';

import { settledBox } from './helpers/settle';

/*
 * Under `appearance: base-select` the select's own label is a UA box that
 * `text-overflow` cannot reach, so a long option label ran under the chevron
 * and out of the field. The label must stop at the content edge, ellipsized.
 */

const MANIFEST = '/demo-manifests/a11y/manifest.json';
const PANEL = '[data-panel-id="pdf-export:panel"]';

test('a long selected label stays inside the select', async ({ page }) => {
    await page.goto(
        `/e2e/harness.html?manifest=${MANIFEST}&plugins=pdf-export`,
        { waitUntil: 'domcontentloaded', timeout: 60000 },
    );
    await page
        .locator('[data-testid="control-bar"]')
        .waitFor({ timeout: 60000 });
    test.skip(
        !(await page.evaluate(() => CSS.supports('appearance: base-select'))),
        'other engines ellipsize their native select label',
    );
    await page.locator('[aria-label="PDF Export"]').first().click();
    const select = page.locator(`${PANEL} select`).first();
    await select.waitFor();
    await settledBox(page, `${PANEL} select`);

    const fit = await select.evaluate((sel: HTMLSelectElement) => {
        for (const option of sel.options)
            option.textContent = `${option.textContent} ${'Discomedusae '.repeat(8)}`;
        // Reselect so the label clones the new text.
        const index = sel.selectedIndex;
        sel.selectedIndex = -1;
        sel.selectedIndex = index;
        const label = sel.querySelector(':scope > button');
        if (!label) return null;
        const style = getComputedStyle(sel);
        const contentEnd =
            sel.getBoundingClientRect().right -
            parseFloat(style.borderRightWidth) -
            parseFloat(style.paddingRight);
        return {
            labelEnd: label.getBoundingClientRect().right,
            contentEnd,
            clipped: label.scrollWidth > label.clientWidth,
            ellipsis: getComputedStyle(label).textOverflow,
        };
    });

    expect(fit).not.toBeNull();
    expect(fit!.labelEnd).toBeLessThanOrEqual(fit!.contentEnd + 0.5);
    expect(fit!.clipped).toBe(true);
    expect(fit!.ellipsis).toBe('ellipsis');
});
