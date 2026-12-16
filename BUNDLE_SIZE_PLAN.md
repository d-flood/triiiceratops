# Core bundle size plan

**Vanilla TypeScript rewrite complete.** Core (`triiiceratops`) and all five first-party plugins are plain TypeScript and render with core's `triiiceratops/ui` toolkit instead of Svelte, keeping the Canvas2D renderer and public viewer API intact.

Measured result for `triiiceratops-element.iife.js`: from 115.5 KB gzip at the start of this plan (111.9 KB gzip on the main release) to **88.6 KB gzip** — well past the original 96–102 KB Svelte-diet target.

## Current baseline

`triiiceratops-element.iife.js`: **290,425 B raw, 90,688 B gzip (88.6 KB), 78,042 B brotli** (`size-baseline.json`), down from 377,357 B raw / 115,457 B gzip / 98,134 B brotli before the rewrite.

### Main release → this release (gzip, 1 KB = 1024 B)

| Bundle / scenario                         | Main release | This release |
| ----------------------------------------- | -----------: | -----------: |
| Core element IIFE                         |     111.9 KB |      88.6 KB |
| `plugin-image-manipulation` IIFE          |      21.6 KB |       6.9 KB |
| `plugin-image-export` IIFE                |      33.4 KB |      14.1 KB |
| `plugin-pdf-export` IIFE                  |      36.8 KB |      17.2 KB |
| `plugin-annotation-editor` IIFE           |      45.0 KB |      21.4 KB |
| `plugin-av` IIFE                          |      15.7 KB |      15.3 KB |
| Script-tag page (core + all five plugins) |     264.3 KB |     163.5 KB |
| All five plugins bundled (non-Svelte app) |     145.8 KB |      46.9 KB |
| All five plugins bundled (Svelte app)     |      68.5 KB |      46.9 KB |

### Core element slice breakdown

| Slice                                                | ≈ gzip  | Share | Notes                                            |
| ---------------------------------------------------- | ------- | ----- | ------------------------------------------------ |
| Plain-TS views (`views/` + `components/`)            | 27.6 KB | 31%   | Replaces Svelte components + `@triiiceratops/ui` |
| Renderer                                             | 17.3 KB | 20%   | Canvas2D tile renderer                           |
| Utils (IIIF parsing, content state, search)          | 12.4 KB | 14%   | Pure TS utilities                                |
| Stylesheet (one 57.2 KB raw string)                  | 11.4 KB | 13%   | Measured directly                                |
| State                                                | 10.3 KB | 12%   | Plain TS + `TrackedMap`/`TrackedSet`             |
| Toolkit, icons, messages, theming, runtime (`other`) | 9.5 KB  | 11%   | Includes `dom.ts` and `reactive.ts`              |
| Svelte runtime                                       | 0 KB    | 0%    | Retired (was 20.4 KB / 18%)                      |

The stylesheet figure is measured. The JavaScript slices are per-module shares scaled to the remaining bytes (`size-attribution.json`).

### Pre-rewrite measured ceilings

Each is a whole-artifact gzip difference against a matched control, from deleting the feature. They overlap, and a behavior-complete replacement saves less.

| Deletion experiment                                         | Gzip     |
| ----------------------------------------------------------- | -------- |
| Value handling in `NativeSelect`, `Range`, `TextInput`      | 938 B    |
| All eight transition and FLIP directives                    | 2,376 B  |
| `Toolbar` and `ViewerControls`, with exclusive dependencies | 17,138 B |
| The embedded stylesheet                                     | 12,681 B |
| Mangling every non-DOM property (unsafe; 4.3 KB brotli)     | 5.7 KB   |

## Plan

Steps 0 and 1 below were superseded once the vanilla TypeScript rewrite eliminated the Svelte runtime and `@triiiceratops/ui` altogether; steps 2–5 remain the menu for further reductions on the plain-TS codebase. Savings below are the original pre-rewrite estimates.

| Step                        | Est. gzip saving | Risk   | Status                                         |
| --------------------------- | ---------------- | ------ | ---------------------------------------------- |
| 0. Attribution in CI        | none             | low    | Done (`size-attribution.json`)                 |
| 1. Svelte runtime diet      | 5–7 KB           | low    | Superseded by the vanilla TS rewrite (-23 KB)  |
| 2. Stylesheet and icons     | 2–4 KB           | low    | Partially done (stylesheet 65.8 → 57.2 KB raw) |
| 3. Scoped property mangling | 3–4 KB           | medium | Open                                           |
| 4. Largest-module audit     | 2–4 KB           | low    | Open                                           |
| 5. Runtime performance      | none             | low    | Shared `adoptedStyleSheets` done; rest open    |

### 0. Attribution in CI

`scripts/size-check.mjs` sees only totals. Add a per-slice report from Rollup's `chunk.modules[id].renderedLength`, minified per module.

- Count the stylesheet separately. `elementStylesheet.ts` injects component CSS outside module accounting, so a module-only report misses about 50 KB raw.
- Report `core:svelte-consumer` alongside the element. Every later step is judged on both.

### 1. Svelte runtime diet

Each item removes whole runtime modules that are retained today. Land them one at a time, in this order.

| Change                                                   | Runtime modules dropped                             | Evidence               |
| -------------------------------------------------------- | --------------------------------------------------- | ---------------------- |
| Form bindings to explicit handlers                       | `bindings/select.js`, `bindings/input.js`, `shared` | 938 B gzip ceiling     |
| Transitions and FLIP to CSS or WAAPI                     | `transitions.js`, `animate`, `transition`, `easing` | 2,376 B gzip ceiling   |
| `SvelteMap` / `SvelteSet` to tracked native collections  | `reactivity/map.js`, `reactivity/set.js`            | ~3.0 KB min, estimated |
| `$state` audit: object and array holders to `$state.raw` | `proxy.js`                                          | ~2.7 KB min, estimated |
| Extend `svelteRuntimeTrims.ts`                           | `boundary.js`, async paths in `batch.js`            | ~3.9 KB min, estimated |

**Form bindings.** Sites: `<select {value}>` in `NativeSelect`; `bind:value` in `Range`, `TextInput` and `SearchPanel`; `bind:checked` in `Toggle` and `Checkbox`.

- `bindings/input.js` drops only when all five `bind:` sites are gone.
- Preserve programmatic value updates.

**Transitions.** Sites: `fly` and `flip` in `PanelStack`; five `slideAxis` and one `expandGallery` in `TriiiceratopsViewer`.

- Svelte already runs these on Web Animations, so judge the replacement on compressed bytes, not on speed.
- Verify rapid reversal, reduced motion, focus return, and canvas resizing through the settled frame.

**Collections.** Sites: nine `ViewerState` fields, plus `StructuresPanel` and `SearchPanel`.

- Replace with a `TrackedMap` / `TrackedSet` of about 25 lines: extend native `Map` / `Set`, read a `$state.raw` version counter on access, and bump it on mutation.
- The public types are already plain `Map` / `Set`, so the change is API-neutral.
- Update the `instanceof SvelteMap` / `SvelteSet` checks in `ViewerState`'s watcher.
- Per-key granularity is lost. Check `publishedPluginStates`, `pluginUiState` and `companionPhases` for extra invalidation: one plugin's write must not re-run every other plugin's readers at a cost that shows in frame time.

**`$state` audit.** There are 67 `$state(` sites; 15 more already use `$state.raw`.

- `proxy.js` drops only when no remaining site proxies, so audit each site instead of converting blindly.
- `manifestsState.manifests` deep-proxies raw IIIF JSON. Moving it to `$state.raw` removes proxy traps from manifest reads and the `#rawJson` `WeakMap` beside it.

**Trims.** `boundary.js` is retained with no `<svelte:boundary>` in core. New trims follow the existing fail-closed pattern: the build throws when the patched Svelte source text changes.

**Optional: `{@html}`.** `blocks/html.js` drops only if all three sites go: `TriiiceratopsViewerElement` (covered by step 5), `Icon` and `PluginIcon`. Estimated 0.5 KB gzip; do it only if a measurement confirms that.

### 2. Stylesheet and icons

The sheet is 65.8 KB raw. Custom-property references are 11.9 KB of it (765 references to 129 names), and there are 57 `color-mix()` expressions, 40 of them distinct.

- Extract the repeated frosted-glass, hairline-border, focus and `color-mix()` rules into shared classes.
- Share equivalent rules across toolbar, navigation and transport. Preserve theme tokens and mobile docking.
- Shorten private custom properties and internal class names in the shadow-DOM build only. The names in `api-reports/css-tokens.json`, every `data-*` attribute and `.viewer-root` stay.
- Round `oklch()` decimals in the themes to one or two places.
- In `generate-icons.ts`, quantize path coordinates and emit the shortest relative commands. Verify crispness at 20–24 px.

### 3. Scoped property mangling

The unsafe run renames IIIF JSON keys and the `ELEMENT_PROPS` attribute table. Capture most of its 5.7 KB safely with one of:

- a naming convention for internal fields plus a Terser `mangle.properties.regex` in `terserElement.ts`, or
- a reserved list generated from `api-reports` plus the IIIF keys core reads.

Gate it with `check-element-artifact.mjs`, `distributions.test.ts` and the e2e specs that drive the built element. This is the only step that reaches the renderer, utils and state slices (about 40 KB gzip).

### 4. Largest-module audit

| Module                       | Min bytes |
| ---------------------------- | --------- |
| `state/viewer.ts`            | 25.7 KB   |
| `renderer/canvasRenderer.ts` | 17.9 KB   |
| `views/Viewer.ts`            | 15.8 KB   |
| `views/Toolbar.ts`           | 11.1 KB   |
| `renderer/planScene.ts`      | 8.8 KB    |

- The state layer runs signals plus a parallel `NOTIFYING_MEMBERS` path through `trackWatchedMembers()`; look there first.
- In `Toolbar`, consolidate repeated button and flyout markup around its existing keyed action descriptors.

### 5. Runtime performance

These do not change size. Gains are unmeasured, so each is an experiment that lands only on a measured improvement.

- **Shared stylesheet.** Replace the per-viewer `{@html '<style>…'}` in `TriiiceratopsViewerElement` with one `CSSStyleSheet` on `adoptedStyleSheets`. The sheet is then parsed once per page, not once per viewer.
- **Overlays.** On an annotation-heavy manifest, drive `AnnotationOverlay` and `AnnotationShapeOverlay` from `subscribeFrame` directly, without the per-frame state tick and `flushSync()`. Check connector alignment during motion.
- **Config diffing.** Replace `JSON.stringify(rest)` in `TriiiceratopsViewer` with `sameJson`.
- **Choice key.** Replace the `visibleChoiceKey` string with an integer revision.
- **First tile.** Confirm what the first image request waits on today, then try starting it at manifest registration instead of after effects and the first animation frame.

## Acceptance gates

Every step passes all of these before it lands.

- **Size.** Compare gzip and brotli for both element builds, `core:svelte-consumer`, and core plus AV.
- **Speed.** Equal or better cold navigation-to-first-painted-tile time, p95 pan/zoom frame time, and decoded-image memory, on matched runs.
- **Behavior.** Public API reports unchanged; Svelte reactive reads, server rendering and hydration intact; keyboard and mobile behavior identical.
- **Compatibility.** First-party plugin IIFEs work against core's `window.Triiiceratops.ui` (`shared-ui`) and AV against `window.Triiiceratops.core` (`shared-core-utils`).

```sh
pnpm build:all
pnpm api:check
pnpm test
pnpm test:e2e
pnpm test:packed
pnpm perf:compare
pnpm size:check:pair
```

Then run `pnpm size:baseline` and update `perf-budgets.json` in a reviewed commit.

## Out of scope / completed beyond plan

- **Chunking the element.** It cuts initial load, not total bytes, and it ends single-file delivery of the IIFE. Treat it as a separate product decision.
- **Vanilla TypeScript rewrite (done).** Core and all five first-party plugins are now plain TypeScript, rendering with core's public `triiiceratops/ui` toolkit (published on `window.Triiiceratops.ui` behind `shared-ui`). As anticipated, `window.Triiiceratops.svelte`, `window.Triiiceratops.svelteInternal`, core's Svelte-helper shim, the internal `@triiiceratops/ui` Svelte package, the `shared-svelte-runtime` capability, and every plugin's `dist/svelte/` export-condition build were retired. `triiiceratops/svelte` remains supported as a thin Svelte 5 wrapper over the custom element.
