import { expect } from '@playwright/test';

// svelte-vite: Vite + Svelte app on `triiiceratops/svelte`: component, exported state, empty stylesheet.
export default {
    name: 'svelte-vite',
    buildScript: 'build',
    serveDir: 'dist',
    manifestTarget: 'public/manifest.json',
    browser: true,
    async assert({ page, baseURL, consoleMessages, pageErrors }) {
        await page.goto(`${baseURL}/`, { waitUntil: 'load' });

        await expect(page.locator('#triiiceratops-viewer')).toBeVisible({
            timeout: 30_000,
        });
        await expect(
            page.locator('#triiiceratops-viewer canvas').first(),
        ).toBeVisible({ timeout: 30_000 });

        const bg = await page.evaluate(() => {
            const el = document
                .querySelector('triiiceratops-viewer')
                ?.shadowRoot?.querySelector('#triiiceratops-viewer');
            return el ? getComputedStyle(el).backgroundColor : null;
        });
        expect(
            bg,
            'viewer root should be styled by its shadow stylesheet',
        ).not.toBeNull();
        expect(bg).not.toBe('rgba(0, 0, 0, 0)');

        // Bound and standalone state both update Svelte markup.
        await expect(page.locator('[data-bound-canvas]')).not.toHaveText('');
        await expect(page.locator('[data-standalone]')).toHaveText('false');
        await page.locator('[data-toggle]').click();
        await expect(page.locator('[data-standalone]')).toHaveText('true');

        await page.locator('[data-update]').click();
        const root = page.locator('#triiiceratops-viewer');
        await expect(root).toHaveAttribute('data-nav-edge', 'top');
        await expect(root).toHaveCSS('background-color', 'rgb(18, 52, 86)');
        await expect(page.locator('[data-probe]')).toHaveCount(0);
        await page.locator('[data-open]').click();
        await expect(page.locator('[data-probe]')).toBeVisible();
        await expect(page.locator('[data-probe]')).toHaveCSS(
            'color',
            'rgb(9, 8, 7)',
        );

        const requests = [];
        page.on('request', (request) => {
            if (request.url().endsWith('/offline.json'))
                requests.push(request.url());
        });
        await page.locator('[data-cache]').click();
        await expect(page.locator('[data-bound-canvas]')).toHaveText(
            'canvas/offline',
        );
        expect(requests).toEqual([]);

        expect(
            consoleMessages
                .map((m) => m.text)
                .filter((text) => text.includes('shadowrootmode')),
            'no declarative shadow DOM console messages',
        ).toEqual([]);

        expect(
            pageErrors.map((e) => e.message),
            'no uncaught page errors',
        ).toEqual([]);
    },
};
