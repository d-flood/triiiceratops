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

test('inherits derived host tokens before and after a theme override', async ({
    page,
}) => {
    await page.goto(`/e2e/harness.html?manifest=${MANIFEST}&plugins=`);
    const host = page.locator('triiiceratops-viewer');
    const root = host.locator('.viewer-root');
    await page.addStyleTag({
        content: `triiiceratops-viewer {
        --tri-panel-bg: #1e1e2e;
        --tri-metadata-panel-bg: #181825;
        --tri-radius-controls: 9999px;
    }`,
    });
    await host.evaluate((el) => el.removeAttribute('theme'));
    const tokens = () =>
        root.evaluate((el) => {
            const css = getComputedStyle(el);
            return ['--tri-metadata-panel-bg', '--tri-radius-controls'].map(
                (name) => css.getPropertyValue(name).trim(),
            );
        });
    await expect.poll(tokens).toEqual(['#181825', '9999px']);
    await host.evaluate((el) =>
        el.setAttribute('theme-config', '{"radiusControls":"2px"}'),
    );
    await expect.poll(async () => (await tokens())[1]).toBe('2px');
    await host.evaluate((el) => el.removeAttribute('theme-config'));
    await expect.poll(tokens).toEqual(['#181825', '9999px']);
});

test('can retheme a viewer after moving it to another document', async ({
    page,
}) => {
    await page.goto(`/e2e/harness.html?manifest=${MANIFEST}&plugins=`);
    const host = page.locator('triiiceratops-viewer');
    await host.locator('.viewer-root').waitFor();
    await host.evaluate((el) => {
        el.setAttribute('theme', 'teal');
        const frame = document.createElement('iframe');
        document.body.append(frame);
        frame.contentDocument!.body.append(el);
    });
    const moved = page.frameLocator('iframe').locator('triiiceratops-viewer');
    const root = moved.locator('.viewer-root');
    await expect(root).toHaveAttribute('data-theme', 'teal');
    await moved.evaluate((el) => el.setAttribute('theme', 'dark'));
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await expect(root).not.toHaveClass(/retheming/);
});
