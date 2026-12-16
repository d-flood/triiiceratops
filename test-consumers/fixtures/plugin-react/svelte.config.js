import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// Preprocess so the packed `TriiiceratopsViewer.svelte` wrapper's `lang="ts"`
// scripts compile in this consumer; `ViewerState` is plain `state/viewer.js`.
export default {
    preprocess: vitePreprocess(),
};
