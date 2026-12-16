<script lang="ts">
    import { onMount } from 'svelte';
    import { TriiiceratopsViewer, type SdkPlugin } from 'triiiceratops/svelte';

    import { SITE_VIEWER_THEME } from '../viewerTheme';
    import type { ViewerConfig } from '../viewerConfig';
    import RecipeList from './RecipeList.svelte';
    import { DEFAULT_MANIFEST_URL } from './manifestCatalog';

    let ready = $state(false);
    let plugins = $state.raw<readonly SdkPlugin[]>([]);
    let manifestUrl = $state(DEFAULT_MANIFEST_URL);

    const config: ViewerConfig = { toolbarOpen: true };

    onMount(() => {
        const start = async () => {
            const [av, image] = await Promise.all([
                import('@triiiceratops/plugin-av'),
                import('@triiiceratops/plugin-image-manipulation'),
            ]);
            plugins = [av.AvPlugin, image.ImageManipulationPlugin];
            ready = true;
        };

        if (document.readyState === 'complete') {
            void start();
            return;
        }
        const run = () => void start();
        addEventListener('load', run, { once: true });
        return () => removeEventListener('load', run);
    });
</script>

<div class="recstage">
    <RecipeList
        activeUrl={manifestUrl}
        onSelect={(url) => (manifestUrl = url)}
    />

    <div class="recstage__viewer">
        <TriiiceratopsViewer
            autoRegister={ready}
            manifestId={manifestUrl}
            {config}
            {plugins}
            themeConfig={SITE_VIEWER_THEME}
        />
    </div>
</div>
