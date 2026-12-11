import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createPublishedServer } from './serve-published.mjs';

function listen(server) {
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => resolve(server.address().port));
    });
}

function close(server) {
    return new Promise((resolve) => server.close(resolve));
}

const root = fileURLToPath(new URL('../build/', import.meta.url));
const server = createPublishedServer(root);
const port = await listen(server);

try {
    const url = `http://127.0.0.1:${port}/`;
    const results = [];
    for (const [preset, config] of [
        ['desktop', desktopConfig],
        ['mobile', undefined],
    ]) {
        const probe = createServer();
        const cdpPort = await listen(probe);
        await close(probe);
        const browser = await chromium.launch({
            args: [`--remote-debugging-port=${cdpPort}`],
        });
        try {
            const run = await lighthouse(
                url,
                { port: cdpPort, output: 'json', logLevel: 'error' },
                config,
            );
            if (!run?.lhr)
                throw new Error(`No Lighthouse report for ${preset}`);
            const { categories, audits } = run.lhr;
            results.push({
                preset,
                ...Object.fromEntries(
                    [
                        'performance',
                        'accessibility',
                        'best-practices',
                        'seo',
                    ].map((id) => [id, Math.round(categories[id].score * 100)]),
                ),
                FCP: audits['first-contentful-paint'].displayValue,
                LCP: audits['largest-contentful-paint'].displayValue,
                TBT: audits['total-blocking-time'].displayValue,
                CLS: audits['cumulative-layout-shift'].displayValue,
            });
            console.table(results);
        } finally {
            await browser.close();
        }
    }
} finally {
    await close(server);
}
