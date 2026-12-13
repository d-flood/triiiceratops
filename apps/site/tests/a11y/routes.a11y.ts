import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { DOCS_ROOT, DOC_ROUTES, ROUTES } from '../../src/lib/routes';
import { HOSTED_VIEWER_PATH } from '../../src/lib/site';
import { expectAxeClean } from './helpers/axe';
import { holdHero } from './helpers/hero';
import {
    MODES,
    PHONE,
    VIEWER,
    expectLoaded,
    expectPageClean,
    openPage,
    openSite,
    ready,
} from './helpers/site';

const PATHS = [
    ...[...ROUTES, ...DOC_ROUTES].map((route) => route.path),
    HOSTED_VIEWER_PATH,
];

const EXAMPLES = (
    JSON.parse(
        readFileSync(
            new URL('../../../../site-urls.json', import.meta.url),
            'utf8',
        ),
    ) as { urls: { url: string; owner: string }[] }
).urls
    .filter(({ url, owner }) => owner === 'examples' && url.endsWith('/'))
    .map(({ url }) => url);

test('the build publishes consumer examples to scan', () => {
    expect(EXAMPLES).not.toHaveLength(0);
});

for (const mode of MODES) {
    test.describe(`site ${mode}`, () => {
        for (const path of PATHS) {
            test(`${path} is axe-clean`, async ({ page }) => {
                await openSite(page, path, mode);
                if (path === '/') await holdHero(page);
                // Opened on nothing, the hosted viewer mounts late and stays empty.
                if (path === HOSTED_VIEWER_PATH) {
                    await expect(page.locator(VIEWER)).toHaveCount(1);
                }
                await ready(page);
                if (path !== HOSTED_VIEWER_PATH) await expectLoaded(page);
                await expectPageClean(page, `${path} (site ${mode})`);
            });
        }

        for (const path of EXAMPLES) {
            test(`${path} is axe-clean`, async ({ page }) => {
                await openPage(page, path, mode);
                await expect(page.locator(VIEWER)).not.toHaveCount(0);
                await ready(page);
                await expectLoaded(page);
                await expectPageClean(page, `${path} (prefers ${mode})`);
            });
        }

        test('search results are axe-clean', async ({ page }) => {
            await openSite(page, '/install/', mode);
            await ready(page);
            await page
                .getByRole('searchbox', { name: 'Search this site' })
                .first()
                .fill('bundler');
            await expect(page.locator('nav.rail .search__status')).toHaveText(
                /pages? match/,
            );
            await expect(
                page.locator('nav.rail .search__results a').first(),
            ).toBeVisible();
            await ready(page);
            await expectAxeClean(page, `search results (site ${mode})`);
        });

        for (const path of ['/', DOCS_ROOT]) {
            test(`${path} mobile navigation is axe-clean`, async ({ page }) => {
                await page.setViewportSize(PHONE);
                await openSite(page, path, mode);
                if (path === '/') await holdHero(page);
                await ready(page);
                const sheet = page.getByRole('dialog', {
                    name: 'Site navigation',
                });
                await expect(async () => {
                    await page
                        .getByRole('button', { name: 'Open navigation' })
                        .click();
                    await expect(sheet).toBeVisible({ timeout: 1000 });
                }).toPass();
                await ready(page);
                await expectAxeClean(
                    page,
                    `${path} mobile navigation (site ${mode})`,
                );
            });
        }
    });
}
