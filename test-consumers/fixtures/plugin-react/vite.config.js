import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// Svelte tooling is needed only because `triiiceratops/svelte` ships the
// uncompiled `TriiiceratopsViewer.svelte` wrapper; `ViewerState` is plain
// `state/viewer.js`. No `.svelte` components are authored in this fixture.
export default defineConfig({
    plugins: [svelte()],
});
