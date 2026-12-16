import { defineConfig } from 'vitest/config';

import { coverage } from '../../vitest.coverage.js';

// The activation tests drive real media elements in jsdom.
// `@triiiceratops/plugin-sdk/testing` (and, through it, `triiiceratops/testing`)
// resolve from their built dists — build the workspace before running
// (`pnpm build:all`), exactly as the SDK's own tests require.
export default defineConfig({
    resolve: { conditions: ['browser'] },
    test: {
        coverage,
        // Vitest stubs CSS to an empty string by default, `?raw` imports
        // included, and the stage tests assert computed styles against the real
        // sheet (`styles.ts` → `stage.css`).
        css: { include: [/stage\.css/] },
        environment: 'jsdom',
        include: ['src/**/*.test.ts'],
        globals: false,
    },
});
