import { test, expect } from '@playwright/test';

/*
 * A `themeConfig` with no named theme puts its overrides on `.viewer-root`
 * without a `data-theme`, so the derived chrome tokens must re-resolve there
 * rather than keep the values `:host` resolved from the defaults.
 */

const MANIFEST = '/demo-manifests/e2e/manifest.json';
const CONTENT = 'rgb(1, 2, 3)';
const TOOLBAR_BG = 'rgb(4, 5, 6)';

test('nav bar follows a themeConfig with no named theme', async ({ page }) => {
    await page.goto(`/e2e/harness.html?manifest=${MANIFEST}&plugins=`, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
    });
    const bar = page.locator('[data-testid="control-bar"]');
    await bar.waitFor({ timeout: 60000 });

    await page.locator('triiiceratops-viewer').evaluate(
        (el, config) => {
            el.removeAttribute('theme');
            el.setAttribute('theme-config', JSON.stringify(config));
        },
        { content: CONTENT, toolbarBg: TOOLBAR_BG },
    );

    await expect(bar).toHaveCSS('color', CONTENT);
    await expect
        .poll(() =>
            bar.evaluate((el, bg) => {
                const reference = document.createElement('div');
                reference.style.backgroundColor = `color-mix(in oklab, ${bg} 70%, transparent)`;
                el.append(reference);
                const expected = getComputedStyle(reference).backgroundColor;
                reference.remove();
                return (
                    getComputedStyle(el, '::before').backgroundColor ===
                    expected
                );
            }, TOOLBAR_BG),
        )
        .toBe(true);
});
