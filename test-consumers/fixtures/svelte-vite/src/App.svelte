<script>
    // Consume ONLY the packed tarball's public surface:
    //   - the Svelte component export and the state exported beside it
    //   - the documented stylesheet export
    import { mount, unmount } from 'svelte';
    import Panel from './Panel.svelte';
    import {
        TriiiceratopsViewer,
        ViewerState,
        manifestsState,
    } from 'triiiceratops/svelte';
    import 'triiiceratops/style.css';

    let viewerState = $state();
    const standalone = new ViewerState();
    let config = $state({ nav: { edge: 'bottom' } });
    let themeConfig = $state({ viewerBg: '#ffffff' });
    let plugins = $state([]);
    let manifestId = $state('/manifest.json');

    function update() {
        config.nav.edge = 'top';
        themeConfig.viewerBg = '#123456';
        plugins.push({
            kind: 'triiiceratops-plugin',
            name: 'probe',
            target: 'panel',
            icon: { kind: 'svg', inner: '<path d="M0 0h1v1Z" />' },
            view: {},
            activate({ container }) {
                const panel = mount(Panel, { target: container });
                return { deactivate: () => unmount(panel) };
            },
        });
    }

    async function openCached() {
        const json = await (await fetch('/manifest.json')).json();
        json.id = '/offline.json';
        json.items[0].id = 'canvas/offline';
        manifestsState.registerManifest(json.id, json);
        manifestId = json.id;
    }
</script>

<p data-bound-canvas>{viewerState?.canvasId ?? ''}</p>
<p data-standalone>{standalone.showSearchPanel}</p>
<button
    data-toggle
    onclick={() => (standalone.showSearchPanel = !standalone.showSearchPanel)}
    >toggle</button
>
<button data-update onclick={update}>update</button>
<button data-open onclick={() => viewerState.setPluginOpen('probe', true)}
    >open</button
>
<button data-cache onclick={openCached}>cached</button>
<div style="width: 100vw; height: 100vh">
    <TriiiceratopsViewer
        {manifestId}
        {config}
        {themeConfig}
        {plugins}
        bind:viewerState
    />
</div>
