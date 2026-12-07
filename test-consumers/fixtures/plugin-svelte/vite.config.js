import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// The plugin UI is a Svelte 5 component, and `triiiceratops/svelte` ships the
// uncompiled `TriiiceratopsViewer.svelte` wrapper. `ViewerState`
// (`state/viewer.js` in the packed dist) needs no compilation here.
export default defineConfig({
    plugins: [svelte()],
});
