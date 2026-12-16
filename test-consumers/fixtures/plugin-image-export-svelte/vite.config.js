import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

// The consumer app + core's `TriiiceratopsViewer.svelte` wrapper are compiled
// by this app's Svelte runtime. The packed plugin resolves to its precompiled
// `svelte`-condition build, which imports this same runtime.
export default defineConfig({
    plugins: [svelte()],
});
