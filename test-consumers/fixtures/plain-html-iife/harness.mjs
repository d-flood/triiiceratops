import { expect } from '@playwright/test';

// plain-html-iife: no bundler; static page loads the element IIFE.
export default {
    name: 'plain-html-iife',
    buildScript: null,
    serveDir: '.',
    manifestTarget: 'manifest.json',
    browser: true,
    async assert({ page, baseURL, pageErrors }) {
        await page.goto(`${baseURL}/`, { waitUntil: 'load' });

        await expect(page.locator('triiiceratops-viewer')).toBeVisible({
            timeout: 30_000,
        });
        await expect(
            page.locator('#triiiceratops-viewer canvas').first(),
        ).toBeVisible({ timeout: 30_000 });

        const staticContext = await page
            .context()
            .browser()
            .newContext({ javaScriptEnabled: false });
        try {
            const staticPage = await staticContext.newPage();
            await staticPage.goto(`${baseURL}/prerender.html`);
            await expect(staticPage.getByText('Loading viewer…')).toBeVisible();
        } finally {
            await staticContext.close();
        }

        await page.goto(`${baseURL}/prerender.html`, { waitUntil: 'load' });
        await expect(
            page.locator('#triiiceratops-viewer canvas').first(),
        ).toBeVisible({
            timeout: 30_000,
        });
        await expect(page.getByText('Loading viewer…')).toHaveCount(0);

        expect(
            pageErrors.map((e) => e.message),
            'no uncaught page errors',
        ).toEqual([]);
    },
};
