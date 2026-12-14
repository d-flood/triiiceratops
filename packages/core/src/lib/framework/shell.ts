const colors = {
    light: ['#fff', '#202024'],
    dark: ['oklch(25.33% 0.016 252.42)', 'oklch(97.807% 0.029 256.847)'],
    teal: ['oklch(97.788% 0.004 56.375)', 'oklch(23.574% 0.066 313.189)'],
    dracula: ['oklch(28.822% 0.022 277.508)', 'oklch(97.747% 0.007 106.545)'],
};

export function viewerShell(theme?: string): string {
    const [background, content] =
        theme === 'dark' || theme === 'teal' || theme === 'dracula'
            ? colors[theme]
            : colors.light;
    return `<template shadowrootmode="open">
<div class="tri-prerender" part="prerender" role="status" style="width:100%;height:100%;display:grid;place-items:center;background:var(--tri-viewer-bg, ${background});color:var(--tri-content, ${content});font:0.875rem system-ui, sans-serif">
    <span part="prerender-status">Loading viewer…</span>
</div>
</template>`;
}
