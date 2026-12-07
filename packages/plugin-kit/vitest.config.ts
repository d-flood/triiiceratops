import { defineConfig } from 'vitest/config';

import { coverage } from '../../vitest.coverage.js';

export default defineConfig({
    test: {
        coverage,
        environment: 'jsdom',
        include: ['src/**/*.test.ts'],
        globals: false,
    },
});
