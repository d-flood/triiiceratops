import { defineConfig } from 'vitest/config';

import { coverage } from '../../vitest.coverage.js';

// `@triiiceratops/plugin-sdk/testing` (and, through it, `triiiceratops/testing`)
// resolve from their built dists — build the workspace before running
// (`pnpm build:all`), exactly as the SDK's own tests require.
export default defineConfig({
    test: {
        coverage,
        environment: 'jsdom',
        include: ['src/**/*.test.ts'],
        globals: false,
    },
});
