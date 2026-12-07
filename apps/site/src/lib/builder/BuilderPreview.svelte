<script lang="ts">
    import { onMount } from 'svelte';
    import type { BuiltInTheme, ThemeConfig } from 'triiiceratops';

    import type { SitePlugin } from '../sitePlugins';
    import type { ViewerConfig } from '../viewerConfig';
    import { readTokenValues } from './probe';

    let {
        manifestId,
        config,
        plugins,
        theme,
        themeConfig,
        colourTokens,
        lengthTokens,
        percentTokens,
        onbase,
    }: {
        manifestId: string;
        config: ViewerConfig;
        plugins: readonly SitePlugin[];
        theme: BuiltInTheme;
        themeConfig: ThemeConfig;
        colourTokens: readonly string[];
        lengthTokens: readonly string[];
        percentTokens: readonly string[];
        onbase: (base: {
            colours: Record<string, string>;
            lengths: Record<string, number>;
            percents: Record<string, number>;
        }) => void;
    } = $props();

    type ViewerComponent =
        (typeof import('triiiceratops/svelte'))['TriiiceratopsViewer'];

    let Viewer = $state<ViewerComponent | undefined>(undefined);
    let live = $state<HTMLDivElement | undefined>(undefined);
    let probeHost = $state<HTMLDivElement | undefined>(undefined);
    let probe = $state<HTMLDivElement | undefined>(undefined);

    onMount(() => {
        const start = async () => {
            Viewer = (await import('triiiceratops/svelte')).TriiiceratopsViewer;
        };

        if (document.readyState === 'complete') {
            void start();
            return;
        }
        const run = () => void start();
        addEventListener('load', run, { once: true });
        return () => removeEventListener('load', run);
    });

    /* The tokens live only in the viewer's shadow stylesheet, so the probe adopts that sheet. */
    $effect(() => {
        const host = probeHost;
        const container = live;
        if (!host || !container) return;
        let active = true;
        void customElements.whenDefined('triiiceratops-viewer').then(() => {
            const source = container.querySelector(
                'triiiceratops-viewer',
            )?.shadowRoot;
            if (!active || !source || host.shadowRoot) return;
            const root = host.attachShadow({ mode: 'open' });
            root.adoptedStyleSheets = [...source.adoptedStyleSheets];
            for (const style of source.querySelectorAll('style'))
                root.append(style.cloneNode(true));
            const element = document.createElement('div');
            element.className = 'viewer-root';
            root.append(element);
            probe = element;
        });
        return () => {
            active = false;
        };
    });

    /* Attribute first, then read: computed values resolve only where a theme is in scope. */
    $effect(() => {
        const element = probe;
        if (!element || !probeHost) return;

        probeHost.setAttribute('data-theme', theme);
        element.setAttribute('data-theme', theme);
        onbase(
            readTokenValues(element, colourTokens, lengthTokens, percentTokens),
        );
    });
</script>

<div class="pv">
    {#if Viewer === undefined}
        <p class="pv__wait">Loading viewer…</p>
    {:else}
        <div class="pv__probe" bind:this={probeHost}></div>
        <div class="pv__live" bind:this={live}>
            <Viewer {manifestId} {config} {theme} {themeConfig} {plugins} />
        </div>
    {/if}
</div>
