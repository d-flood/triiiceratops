import { expect } from '@playwright/test';

// svelte-vite: Vite + Svelte app on `triiiceratops/svelte`: component, exported state, empty stylesheet.
export default {
    name: 'svelte-vite',
    buildScript: 'build',
    serveDir: 'dist',
    manifestTarget: 'public/manifest.json',
    browser: true,
    async assert({ page, baseURL, pageErrors }) {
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

        expect(
            pageErrors.map((e) => e.message),
            'no uncaught page errors',
        ).toEqual([]);
    },
};
