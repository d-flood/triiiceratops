# @triiiceratops/plugin-pdf-export

## 1.2.0

### Minor Changes

- 1979f2f: Rebuild the panel in plain TypeScript on `triiiceratops/ui`, dropping Svelte, the `svelte` export condition and the optional `svelte` peer; the plugin now requires a core with the `shared-ui` and `shared-core-utils` capabilities.

### Patch Changes

- 2230c64: Secondary, placeholder, alert and error text now paints in a theme's content colour instead of being dimmed or tinted, focus rings and selection marks use contrast-checked colours with a two-tone ring over the image, and media progress and playheads stay distinct in every theme. Annotation and search result rows no longer nest buttons, unnamed controls are labelled, a closed toolbar leaves the tab order and passes focus between its toggles, select labels clear the 24px target minimum, and the select arrow follows right-to-left text.
- Updated dependencies [2230c64]
- Updated dependencies [661abdc]
- Updated dependencies [36ecd2a]
- Updated dependencies [a78436b]
- Updated dependencies [1979f2f]
- Updated dependencies [25a30c7]
- Updated dependencies [01c2f95]
- Updated dependencies [3ab2641]
- Updated dependencies [a78436b]
- Updated dependencies [1979f2f]
    - triiiceratops@1.7.0
    - @triiiceratops/plugin-sdk@1.0.3

## 1.1.4

### Patch Changes

- c3cb1ed: PDF pages are sized from their declared canvas dimensions at 300 ppi instead of from the fetched image, so page sizes stay consistent across devices and between pages.
    - triiiceratops@1.6.0

## 1.1.3

### Patch Changes

- 918a826: PDF and image exports place each painting image in its annotation target box and apply `ImageApiSelector` crops, rotation and mirroring, with PDF pages at the canvas aspect ratio. Painting targets with `xywh=percent:` and `square` selector regions now resolve, and export requests no longer ask an image server to upscale past a region.
- Updated dependencies [918a826]
    - triiiceratops@1.6.0
    - @triiiceratops/plugin-sdk@1.0.3

## 1.1.2

### Patch Changes

- 337a236: Wrap long unbroken cover sheet values, such as URLs, instead of cutting them off.
    - triiiceratops@1.3.0

## 1.1.1

### Patch Changes

- 1a62a36: The canvas number in the nav now opens a list of all canvases, plugin dropdowns fill in options that load late, and `subscribe` no longer forces a flush that could break Svelte's `experimental.async`. Svelte peers now start at 5.29 for core and 5.57.2 for plugins, and the SDK also accepts vitest 3.
- Updated dependencies [1a62a36]
    - triiiceratops@1.2.2
    - @triiiceratops/plugin-sdk@1.0.1

## 1.1.0

### Minor Changes

- 7680539: The `<triiiceratops-viewer>` element is about ~3% smaller and loads/paints the first tile sooner. No breaking changes Plugins now ship `svelte`-condition builds that share the host's Svelte runtime, and the PDF export IIFE loads pdf-lib from a separate chunk (105 KB, down from 543 KB).

### Patch Changes

- Updated dependencies [7680539]
    - triiiceratops@1.2.0
    - @triiiceratops/plugin-sdk@1.0.0

## 1.0.0

### Major Changes

- 34742cb: `@triiiceratops/plugin-pdf-export` 1.0.

    Migrated onto core's first-party image surface, reached through the
    framework-neutral `triiiceratops/image-export` toolkit. With OpenSeadragon gone
    from the viewer the `osd@5` capability goes too — the plugin declares no
    `requiredCapabilities` and states compatibility with a `coreRange` floor alone.
    An audiovisual canvas is recognised as unpaintable (`isUnsupportedCanvasFor`) and
    left out of the document rather than pushed through the image pipeline.

### Patch Changes

- Updated dependencies [34742cb]
- Updated dependencies [34742cb]
    - @triiiceratops/plugin-sdk@1.0.0
    - triiiceratops@1.0.0

## 1.0.0-rc.6

### Patch Changes

- c7ac7bd: Remove the `manifesto.js` dependency. IIIF Presentation 2 and 3 are now parsed first-party from the raw manifest JSON.

    **Canvases from viewer state, and painting annotations and their bodies, are now plain IIIF JSON rather than library objects.** They are typed `any`, so TypeScript will not flag the change: read them as JSON, or use the exported helpers — `getPaintingAnnotations`, `getCanvasId`, `getCanvasLabel`, `resolveCanvasImage`.

    Removed: `ManifestsState.getManifest`, `ManifestEntry.manifesto`, `ViewerState.manifest` (use `viewerState.manifestEntry?.json`), and `SearchProviderContext.manifest` (renamed `manifestJson`).

    Fixed on the way: v3 canvases render every annotation page instead of only the first; v2 `oa:Choice`, `viewingHint`, and sequence-level `viewingDirection` are read at all; v2 painting annotations resolve their `resource` bodies; a Collection no longer throws when handed to the manifest path.

    15.3 KB gzip smaller.

- Updated dependencies [c7ac7bd]
    - triiiceratops@1.0.0-rc.36
    - @triiiceratops/plugin-sdk@1.0.0-rc.6

## 1.0.0-rc.5

### Patch Changes

- Updated dependencies [6510417]
- Updated dependencies [246dbda]
- Updated dependencies [f7630d2]
- Updated dependencies [971e748]
- Updated dependencies [4afa631]
- Updated dependencies [b975980]
- Updated dependencies [2f9538c]
- Updated dependencies [1fae8dd]
- Updated dependencies [140c2c0]
- Updated dependencies [cef4153]
- Updated dependencies [90a5701]
- Updated dependencies [2c9dcdb]
- Updated dependencies [15fd990]
- Updated dependencies [140c2c0]
    - triiiceratops@1.0.0-rc.33
    - @triiiceratops/plugin-sdk@1.0.0-rc.6

## 1.0.0-rc.4

### Patch Changes

- b6bc43f: Fix SDK plugin chrome being labelled with the raw package name. A plugin's toolbar tooltip/aria-label and its docked-panel header rendered `@triiiceratops/plugin-pdf-export` instead of "PDF Export": core passed `SdkPluginMeta.name` — the package-qualified identity — straight through as display copy, and then resolved it against CORE's message catalog, where a plugin's own title key never lives.

    `definePlugin` gains an optional `title`. Core resolves it through the plugin's OWN `catalog` in the viewer's active locale (English fallback), so plugin titles stay translated and follow a `config.locale` change; a `title` with no matching catalog key renders verbatim, so a monolingual plugin can just write `title: 'My Plugin'`. All four first-party plugins now declare their existing catalog title keys, restoring their localized names (`PDF Export` / `PDF-Export`, `Download Image` / `Bild herunterladen`, `Image Adjustments` / `Bildanpassungen`, `Annotation Editor` / `Anmerkungs-Editor`). The image-manipulation flyout's toggle and dialog `aria-label` now also agree with the label announced inside it.

    Backwards compatible: a plugin with no `title` renders exactly what it rendered before — its `name` looked up in core's catalog, else `name` verbatim — and the legacy `PluginDef` path, where `name` IS documented display copy, is unchanged. Do not work around this by overriding `name`: it keys the plugin registry, namespaces the plugin's injected styles, and sets `data-plugin-name`.

- Updated dependencies [4eca8dc]
- Updated dependencies [b6bc43f]
    - triiiceratops@1.0.0-rc.29
    - @triiiceratops/plugin-sdk@1.0.0-rc.5

## 1.0.0-rc.3

### Patch Changes

- Updated dependencies [809d6a6]
- Updated dependencies [63fe1bb]
    - triiiceratops@1.0.0-rc.28
    - @triiiceratops/plugin-sdk@1.0.0-rc.4

## 1.0.0-rc.2

### Patch Changes

- c2505b4: Republish to supersede `1.0.0-rc.1`, whose published tarball carried
  `workspace:^` peer-dependency protocols on `triiiceratops` and
  `@triiiceratops/plugin-sdk` (leftover monorepo linking that was never rewritten
  to real semver ranges). npm cannot parse `workspace:` and crashed consumer
  installs with `EUNSUPPORTEDPROTOCOL`. The release pipeline now rewrites
  `workspace:` ranges before packing and hard-fails the pack on any residual
  `workspace:` protocol, so this cannot regress. No source changed — this
  changeset only cuts a new version through the corrected pipeline.
    - triiiceratops@1.0.0-rc.26

## 1.0.0-rc.1

### Patch Changes

- 064bf1f: Render `@triiiceratops/ui` primitives (and the plugin's own components) with idiomatic, Svelte-scoped `<style>` blocks while staying CSP-safe under a strict `style-src`. The build extracts component CSS (`emitCss: true` + the `@triiiceratops/ui/vite` `bundledCss()` helper) into a single string installed through the root-aware, nonce-aware SDK style service, instead of Svelte's runtime `append_styles` injection (which appends an un-nonced `<style>` the browser blocks). No stray stylesheet ships; the bundle stays self-contained.
- Updated dependencies [064bf1f]
- Updated dependencies [064bf1f]
    - triiiceratops@1.0.0-rc.26
    - @triiiceratops/plugin-sdk@1.0.0-rc.1
