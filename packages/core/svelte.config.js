import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import("@sveltejs/vite-plugin-svelte").SvelteConfig} */
export default {
    // Consult https://svelte.dev/docs#compile-time-svelte-preprocess
    // for more information about preprocessors
    preprocess: vitePreprocess(),
    // No component is compiled as a custom element: `<triiiceratops-viewer>` is
    // the hand-written element in src/lib/views/ViewerElement.ts.
    compilerOptions: {
        customElement: false,
    },
};
