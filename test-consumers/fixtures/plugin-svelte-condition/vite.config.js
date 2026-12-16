import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

// The Svelte plugin adds the `svelte` resolve condition; the packed plugins
// must still resolve to builds that add no Svelte runtime.
export default defineConfig({
    plugins: [svelte()],
});
