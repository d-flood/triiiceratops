import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

// Core's shared plugin packaging policy, by source path: it lives in
// `src/packaging`, which core neither publishes nor exports, so there is no
// package specifier to reach it by. It is monorepo build tooling, never shipped.
import { pluginBuild } from '../core/src/packaging/pluginBuild';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Build the annotation-editor plugin for one format.
 *
 * `BUILD_FORMAT=es`   → `dist/index.js` (the ESM entry) + `dist/testing/index.js`
 *                       (the adapter-conformance kit subpath).
 * `BUILD_FORMAT=iife` → `dist/iife.js` (a `<script>`-loadable bundle that
 *                       registers into `window.Triiiceratops.plugins`).
 *
 * The `/testing` entry imports vitest, which is left external so it resolves
 * from the consumer's own test runner. `#svelte-mount` stays a specifier so the
 * host's bundler picks, by the `svelte` condition, between mounting a
 * `bodyEditor` component with the host's runtime and a stub without Svelte.
 */
const config = pluginBuild({
    root: __dirname,
    name: 'tri-annotation-editor',
    globalName: 'TriiiceratopsPluginAnnotationEditor',
    entries: {
        index: 'src/index.ts',
        'testing/index': 'src/testing/index.ts',
        svelteMount: 'src/svelteMount.ts',
        noSvelteMount: 'src/noSvelteMount.ts',
    },
    iifeEntry: 'src/iife.ts',
    extraExternal: ['vitest', '#svelte-mount', /^svelte(\/|$)/],
});

export default defineConfig(
    process.env.BUILD_FORMAT === 'iife'
        ? {
              ...config,
              resolve: {
                  alias: {
                      '#svelte-mount': resolve(
                          __dirname,
                          'src/noSvelteMount.ts',
                      ),
                  },
              },
          }
        : config,
);
