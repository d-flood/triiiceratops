<script>
    // Consume ONLY the packed tarball's public surface:
    //   - the Svelte component export and the state exported beside it
    //   - the documented stylesheet export
    import { TriiiceratopsViewer, ViewerState } from 'triiiceratops/svelte';
    import 'triiiceratops/style.css';

    let viewerState = $state();
    const standalone = new ViewerState();
</script>

<p data-bound-canvas>{viewerState?.canvasId ?? ''}</p>
<p data-standalone>{standalone.showSearchPanel}</p>
<button
    data-toggle
    onclick={() => (standalone.showSearchPanel = !standalone.showSearchPanel)}
    >toggle</button
>
<div style="width: 100vw; height: 100vh">
    <TriiiceratopsViewer manifestId="/manifest.json" bind:viewerState />
</div>
