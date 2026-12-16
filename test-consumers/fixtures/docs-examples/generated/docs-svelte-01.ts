// GENERATED from apps/site/content/docs/svelte.json — do not edit by hand.
// Regenerate with: node scripts/docs-examples.mjs
import { definePlugin, svgIcon } from '@triiiceratops/plugin-sdk';
import { mount, unmount } from 'svelte';
import Panel from './Panel.svelte';

// In Vite, this can also be `import panelCss from './panel.css?raw'`.
const panelCss = '.my-panel { padding: 1rem; color: var(--tri-panel-content); }';

export const myPlugin = definePlugin({
    name: '@example/my-panel',
    title: 'My panel',
    version: '1.0.0',
    coreRange: '>=1.0.0',
    pluginApiRange: '^1.0.0',
    icon: svgIcon('<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" /></svg>'),
    view: {
        mount(container, context) {
            const release = context.styles.install(panelCss, 'panel');
            const app = mount(Panel, {
                target: container,
                props: { context },
            });
            return () => {
                void unmount(app);
                release();
            };
        },
    },
});
