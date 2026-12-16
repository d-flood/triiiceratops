import { expect } from '@playwright/test';

// sveltekit-ssr: build must succeed SSR-safe; page hydrates with zero mismatch and operates.
export default {
    name: 'sveltekit-ssr',
    buildScript: 'build',
    serveDir: 'build',
    manifestTarget: 'static/manifest.json',
    browser: true,
    async assert({ page, baseURL, consoleMessages, pageErrors }) {
        const res = await page.request.get(`${baseURL}/`);
        expect(res.ok(), 'prerendered index.html served').toBe(true);
        const html = await res.text();
        expect(
            html,
            'SSR HTML must contain the server-rendered viewer element',
        ).toContain('<triiiceratops-viewer');

        expect(html).toContain('<template shadowrootmode="open">');
        const staticContext = await page
            .context()
            .browser()
            .newContext({ javaScriptEnabled: false });
        try {
            const staticPage = await staticContext.newPage();
            await staticPage.goto(`${baseURL}/`);
            await expect(
                staticPage.locator('triiiceratops-viewer .tri-prerender'),
            ).toBeVisible();
        } finally {
            await staticContext.close();
        }

        await page.goto(`${baseURL}/`, { waitUntil: 'load' });
        await expect(
            page.locator('#triiiceratops-viewer canvas').first(),
        ).toBeVisible({ timeout: 30_000 });

        await expect(
            page.locator('triiiceratops-viewer .tri-prerender'),
        ).toHaveCount(0);

        const hydrationWarnings = consoleMessages.filter((m) =>
            /hydrat|mismatch/i.test(m.text),
        );
        expect(
            hydrationWarnings.map((m) => m.text),
            'no hydration-mismatch console messages',
        ).toEqual([]);

        expect(
            pageErrors.map((e) => e.message),
            'no uncaught page errors',
        ).toEqual([]);
    },
};
