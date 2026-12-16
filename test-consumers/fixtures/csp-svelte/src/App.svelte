<script>
    // Consume ONLY packed tarballs: the viewer (and its now-optional stylesheet)
    // from `triiiceratops`, and real plugins whose CSS installs through the SDK style
    // service — under a strict CSP its install takes the nonce-aware `<style>`
    // fallback (driven by the page's <meta property="csp-nonce">).
    //
    // Two plugins: image-manipulation installs one namespaced stylesheet;
    // pdf-export installs its own plus the shared plugin-kit panel styles.
    import { TriiiceratopsViewer } from 'triiiceratops/svelte';
    import 'triiiceratops/style.css';
    import { ImageManipulationPlugin } from '@triiiceratops/plugin-image-manipulation';
    import { PdfExportPlugin } from '@triiiceratops/plugin-pdf-export';
</script>

<div style="width: 100vw; height: 100vh">
    <TriiiceratopsViewer
        manifestId="/manifest.json"
        theme="dark"
        plugins={[ImageManipulationPlugin, PdfExportPlugin]}
    />
</div>
