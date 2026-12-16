# @triiiceratops/plugin-annotation-editor

## 1.3.0

### Minor Changes

- 1979f2f: Rebuild the editor panel and drawing layer in plain TypeScript on `triiiceratops/ui`, dropping the bundled Svelte runtime and the `svelte` export condition; a `bodyEditor.component` still mounts with the host's own Svelte, and the plugin now requires a core with the `shared-ui` and `shared-core-utils` capabilities.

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

## 1.2.0

### Minor Changes

- 891d922: The IIFE build exposes `createAnnotationEditorPlugin` on `window.TriiiceratopsPluginAnnotationEditor`, so script-tag hosts can supply their own adapter without a custom build.

### Patch Changes

- Updated dependencies [891d922]
- Updated dependencies [1fd7942]
- Updated dependencies [1fd7942]
- Updated dependencies [1fd7942]
    - triiiceratops@1.4.0
    - @triiiceratops/plugin-sdk@1.0.3

## 1.1.2

### Patch Changes

- 1296b91: Keep spaces typed into an annotation's note while a drawing tool is armed in the custom element, and show newly saved annotations after the reader has hidden or shown annotations from the panel. Stop throwing `state_unsafe_mutation` when the manifest changes while a transport control has focus.
- Updated dependencies [1296b91]
    - triiiceratops@1.3.1
    - @triiiceratops/plugin-sdk@1.0.3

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

- 34742cb: `@triiiceratops/plugin-annotation-editor` 1.0 — published again, rebuilt on
  core's own primitives.

    Its editing surface is a first-party drawing layer over an overlay layer —
    rectangle, ellipse, polygon, point and whole-canvas tools, every one of them
    operable from the keyboard for creation as well as editing — and
    `@annotorious/annotorious`, `@annotorious/openseadragon` and `openseadragon` are
    gone from its dependencies. Compatibility is a `coreRange` floor with no
    `requiredCapabilities`: overlay layers are not optional in core, so there was
    nothing to require.

    **Breaking for anyone on `1.0.0-rc.7`:**
    - `drawingStyle` is removed. It was typed with an Annotorious type and only ever
      read inside the deleted Annotorious binding. The drawing layer is DOM, styled
      by the `--tri-annotation-*` custom properties instead.
    - `pointStyle` is removed from the plugin's config. It only ever styled the
      Annotorious marker, which is why it goes the way `drawingStyle` does. Nothing
      replaces it in configuration: a marker is theming now, and both core's
      read-only marker and this editor read the same two tokens —
      `--tri-annotation-point-size` and `--tri-annotation-color` — which is what
      makes a point the same size and colour selected and not. The plugin also stops
      re-exporting the `PointStyle` type.
    - `user` keeps its `{ id, name }` shape but is a locally declared type rather
      than an Annotorious one. No call-site change: replace an `import type { User } from '@annotorious/openseadragon'` with `AnnotationEditorUser` from this
      package.
    - The plugin's `:active-edit-id` window `CustomEvent` is removed, along with
      core's `triiiceratops:annotation-editor:request-edit`. Both were deprecated in
      `1.0.0-rc.36`, had no listener, and in-viewer edit coordination is the
      per-viewer `annotationEditBus` channel.

    Nothing about persisted data changed. The v1 LocalStorage namespace and the W3C
    annotation format are the same, so annotations written by `rc.7` load and edit
    without migration — an ellipse simply was not drawable before.

    Everything that was never the Annotorious binding is carried forward unchanged:
    the store, the adapter seam and `LocalStorageAdapter`, display sync, stamping, id
    reconciliation, hydration, persistence-aware undo/redo, the body editor and its
    replacement hook, the extension hooks, the i18n catalog, and the adapter
    conformance suite on the `/testing` subpath.

### Patch Changes

- Updated dependencies [34742cb]
- Updated dependencies [34742cb]
    - @triiiceratops/plugin-sdk@1.0.0
    - triiiceratops@1.0.0

## 1.0.0-rc.7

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

## 1.0.0-rc.6

### Patch Changes

- 7ff8c4b: improve performance of annotation overlays and tooltip positioning
- Updated dependencies [7ff8c4b]
    - triiiceratops@1.0.0-rc.30
    - @triiiceratops/plugin-sdk@1.0.0-rc.5

## 1.0.0-rc.5

### Patch Changes

- b6bc43f: Fix SDK plugin chrome being labelled with the raw package name. A plugin's toolbar tooltip/aria-label and its docked-panel header rendered `@triiiceratops/plugin-pdf-export` instead of "PDF Export": core passed `SdkPluginMeta.name` — the package-qualified identity — straight through as display copy, and then resolved it against CORE's message catalog, where a plugin's own title key never lives.

    `definePlugin` gains an optional `title`. Core resolves it through the plugin's OWN `catalog` in the viewer's active locale (English fallback), so plugin titles stay translated and follow a `config.locale` change; a `title` with no matching catalog key renders verbatim, so a monolingual plugin can just write `title: 'My Plugin'`. All four first-party plugins now declare their existing catalog title keys, restoring their localized names (`PDF Export` / `PDF-Export`, `Download Image` / `Bild herunterladen`, `Image Adjustments` / `Bildanpassungen`, `Annotation Editor` / `Anmerkungs-Editor`). The image-manipulation flyout's toggle and dialog `aria-label` now also agree with the label announced inside it.

    Backwards compatible: a plugin with no `title` renders exactly what it rendered before — its `name` looked up in core's catalog, else `name` verbatim — and the legacy `PluginDef` path, where `name` IS documented display copy, is unchanged. Do not work around this by overriding `name`: it keys the plugin registry, namespaces the plugin's injected styles, and sets `data-plugin-name`.

- Updated dependencies [4eca8dc]
- Updated dependencies [b6bc43f]
    - triiiceratops@1.0.0-rc.29
    - @triiiceratops/plugin-sdk@1.0.0-rc.5

## 1.0.0-rc.4

### Patch Changes

- Updated dependencies [809d6a6]
- Updated dependencies [63fe1bb]
    - triiiceratops@1.0.0-rc.28
    - @triiiceratops/plugin-sdk@1.0.0-rc.4

## 1.0.0-rc.3

### Patch Changes

- dfd84ab: Bundle the framework-neutral `triiiceratops/image-export` entry so Node ESM consumers can load it without extensionless relative imports, and inline the annotation editor's Annotorious stylesheet instead of emitting a Vite-only `?inline` package import.
- Updated dependencies [dfd84ab]
    - triiiceratops@1.0.0-rc.27
    - @triiiceratops/plugin-sdk@1.0.0-rc.3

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

- 064bf1f: Migrate onto the core-owned-chrome path and restore the panel presentation to the post-overhaul themed look: core now renders the toolbar button and provides the docked-panel / anchored-flyout surface, so the plugin no longer self-renders a toggle button or self-positions with `position: absolute` — `view.mount` renders content-only. The panel and default body editor render with the shared `@triiiceratops/ui` primitives (Button, Tooltip, Select, TextInput) on the current `--tri-` theme tokens, with idiomatic Svelte-scoped `<style>` blocks whose CSS is extracted at build time and installed through the root-aware, nonce-aware SDK style service (CSP-safe under a strict `style-src`, no stray stylesheet). The editing surface declares `dismiss: 'explicit'` so a flyout is not dismissed by canvas clicks. No change to the store, adapter, display sync, undo/redo, Annotorious integration, or body-editor persistence behavior.

    Consumes the core `triiiceratops/image-export` seam's canvas ↔ image coordinate-space helpers instead of carrying byte-identical copies of the core modules.

    Supports the generic `config.plugins['annotation-editor'].position` runtime override (see the core changeset); the plugin's own `AnnotationEditorConfig.position` construction-time option is removed — it never actually reached rendering and was silently ignored.

- Updated dependencies [064bf1f]
- Updated dependencies [064bf1f]
    - triiiceratops@1.0.0-rc.26
    - @triiiceratops/plugin-sdk@1.0.0-rc.1
