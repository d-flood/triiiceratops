import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

import { coverage } from '../../vitest.coverage.js';

// `@triiiceratops/plugin-sdk/testing` (and, through it, `triiiceratops/testing`)
// resolve from their built dists — build the workspace before running
// (`pnpm build:all`). The browser condition selects Svelte's client runtime for
// the host-component body-editor test.
export default defineConfig({
    resolve: {
        conditions: ['browser'],
        alias: {
            '#svelte-mount': fileURLToPath(
                new URL('./src/svelteMount.ts', import.meta.url),
            ),
        },
    },
    test: {
        coverage,
        environment: 'jsdom',
        include: ['src/**/*.test.ts'],
        globals: false,
    },
});
