# @triiiceratops/plugin-image-manipulation

## 1.3.0

### Minor Changes

- 1979f2f: Rebuild the flyout in plain TypeScript on `triiiceratops/ui`, dropping Svelte, the `svelte` export condition and the optional `svelte` peer; the plugin now requires a core with the `shared-ui` capability.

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

- 15b89b9: Add quarter-turn view rotation (`viewportRotation`, `setViewportRotation`, `subscribeSurfaceKey`) and Image Tools rotate buttons with `R`/`Shift+R` shortcuts.

### Patch Changes

- Updated dependencies [15b89b9]
    - triiiceratops@1.3.0
    - @triiiceratops/plugin-sdk@1.0.2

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

- 34742cb: `@triiiceratops/plugin-image-manipulation` 1.0.

    Migrated onto core's first-party image surface: adjustments are applied through
    `ViewerState.setImageAdjustments` and cleared through `resetImageAdjustments`,
    rather than through OpenSeadragon. With OpenSeadragon gone from the viewer the
    `osd@5` capability goes too — the plugin declares no `requiredCapabilities` and
    states compatibility with a `coreRange` floor alone.

### Patch Changes

- Updated dependencies [34742cb]
- Updated dependencies [34742cb]
    - @triiiceratops/plugin-sdk@1.0.0
    - triiiceratops@1.0.0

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

### Minor Changes

- 064bf1f: Migrate onto the core-owned-chrome path and restore the Flyout to `main`'s design: the plugin sets `dismiss: 'explicit'`, deletes its self-rendered toggle button and `position: absolute` positioning, and renders content-only into the core-provided anchored container — core now renders the toolbar button from `meta.icon` and owns open/close, anchoring, and placement. The Flyout is again a boxless set of three vertical sliders (a themed range rotated −90°) floating over the canvas above a frosted glass base with icon + percentage labels and tooltip-wrapped invert/grayscale/reset actions, using the current `--tri-` theme tokens. It is now idiomatic Svelte, rendering the shared `@triiiceratops/ui` `Range` and `Tooltip` primitives with a Svelte-scoped `<style>` block whose CSS (its own plus the bundled UI primitives') is extracted at build time and installed through the root-aware, nonce-aware SDK style service — CSP-safe under a strict `style-src`, no stray stylesheet.

    Filter state now lives in an Activation-scoped controller created in `view.mount` (per viewer, above the mounted component): the last slider positions survive close→reopen, closing the Flyout leaves the adjustment visible (no reset on close), and filters reset to default on canvas change and on deactivation whether the Flyout is open or closed. Filters are written to the raw OSD canvas via the OSD pass-through, gated on OSD readiness.

### Patch Changes

- Updated dependencies [064bf1f]
- Updated dependencies [064bf1f]
    - triiiceratops@1.0.0-rc.26
    - @triiiceratops/plugin-sdk@1.0.0-rc.1
