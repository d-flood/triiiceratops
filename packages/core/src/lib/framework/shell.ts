export const viewerShell = `<template shadowrootmode="open">
<style>
    :host { display: block; }
    .tri-prerender {
        width: 100%;
        height: 100%;
        display: grid;
        place-items: center;
        background: var(--tri-viewer-bg, #fff);
        color: var(--tri-content, #202024);
        font: 0.875rem system-ui, sans-serif;
    }
    :host([theme="dark"]) .tri-prerender {
        background: var(--tri-viewer-bg, oklch(25.33% 0.016 252.42));
        color: var(--tri-content, oklch(97.807% 0.029 256.847));
    }
    :host([theme="teal"]) .tri-prerender {
        background: var(--tri-viewer-bg, oklch(97.788% 0.004 56.375));
        color: var(--tri-content, oklch(23.574% 0.066 313.189));
    }
    :host([theme="dracula"]) .tri-prerender {
        background: var(--tri-viewer-bg, oklch(28.822% 0.022 277.508));
        color: var(--tri-content, oklch(97.747% 0.007 106.545));
    }
</style>
<div class="tri-prerender" part="prerender" role="status">
    <span part="prerender-status">Loading viewer…</span>
</div>
</template>`;
