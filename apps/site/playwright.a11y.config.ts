import { defineConfig, devices } from '@playwright/test';

import { launchOptions } from '../../scripts/playwright-gpu';

const PORT = process.env.SITE_A11Y_PORT ?? '5181';
const ORIGIN = `http://127.0.0.1:${PORT}`;

export default defineConfig({
    testDir: './tests/a11y',
    testMatch: '**/*.a11y.ts',
    globalSetup: '../../scripts/playwright-gpu.ts',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    timeout: 60_000,
    reporter: 'list',
    use: {
        baseURL: ORIGIN,
        locale: 'en-US',
        reducedMotion: 'reduce',
        screenshot: 'only-on-failure',
    },
    projects: [
        {
            name: 'chromium',
            use: {
                ...devices['Desktop Chrome'],
                launchOptions: launchOptions('chromium'),
            },
        },
    ],
    webServer: {
        command: `node scripts/serve-published.mjs --root build --port ${PORT}`,
        url: ORIGIN,
        reuseExistingServer: false,
    },
});
