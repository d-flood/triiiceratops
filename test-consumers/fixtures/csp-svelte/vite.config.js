import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

// Svelte wrapper over the shadow-DOM element, built under a strict CSP. The
// viewer styles its own shadow root with a nonce-stamped `<style>` (the page
// advertises a `csp-nonce` meta), so `style-src` needs no `unsafe-inline`.
// The module-preload polyfill (an inline <script>) is disabled so `script-src
// 'self'` needs no `unsafe-inline`/nonce for scripts.
export default defineConfig({
    plugins: [svelte()],
    build: {
        modulePreload: { polyfill: false },
    },
});
