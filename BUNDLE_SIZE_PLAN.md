# Core bundle size plan

**Keep Svelte and the Canvas2D renderer. Take about 15% as a single file, with no public API change.**

Target for `triiiceratops-element.iife.js`: from 115.5 KB gzip to 96–102 KB gzip.

## Baseline

`triiiceratops-element.iife.js`: 377,357 B raw, 115,457 B gzip, 98,134 B brotli (`size-baseline.json`).

| Slice                                       | ≈ gzip  | Share | Depends on Svelte? |
| ------------------------------------------- | ------- | ----- | ------------------ |
| Compiled components + `@triiiceratops/ui`   | 35.7 KB | 31%   | partly             |
| Svelte runtime                              | 20.4 KB | 18%   | yes                |
| Renderer                                    | 17.5 KB | 15%   | no                 |
| Utils (IIIF parsing, content state, search) | 14.4 KB | 12%   | no                 |
| Stylesheet (one 65.8 KB string)             | 12.7 KB | 11%   | no                 |
| State                                       | 8.2 KB  | 7%    | slightly           |
| Icons, messages, other                      | 6.5 KB  | 6%    | no                 |

The stylesheet figure is measured. The JavaScript slices are per-module shares scaled to the remaining bytes.

### Measured ceilings

Each is a whole-artifact gzip difference against a matched control, from deleting the feature. They overlap, and a behavior-complete replacement saves less.

| Deletion experiment                                         | Gzip     |
| ----------------------------------------------------------- | -------- |
| Value handling in `NativeSelect`, `Range`, `TextInput`      | 938 B    |
| All eight transition and FLIP directives                    | 2,376 B  |
| `Toolbar` and `ViewerControls`, with exclusive dependencies | 17,138 B |
| The embedded stylesheet                                     | 12,681 B |
| Mangling every non-DOM property (unsafe; 4.3 KB brotli)     | 5.7 KB   |

## Plan

Do the steps in order. Re-measure and re-baseline after each. Savings are estimates.

| Step                        | Est. gzip saving | Risk   |
| --------------------------- | ---------------- | ------ |
| 0. Attribution in CI        | none             | low    |
| 1. Svelte runtime diet      | 5–7 KB           | low    |
| 2. Stylesheet and icons     | 2–4 KB           | low    |
| 3. Scoped property mangling | 3–4 KB           | medium |
| 4. Largest-module audit     | 2–4 KB           | low    |
| 5. Runtime performance      | none             | low    |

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

| Module                                  | Min bytes |
| --------------------------------------- | --------- |
| `state/viewer.svelte.ts`                | 33.9 KB   |
| `components/TriiiceratopsViewer.svelte` | 21.1 KB   |
| `renderer/canvasRenderer.svelte.ts`     | 18.8 KB   |
| `components/Toolbar.svelte`             | 17.2 KB   |
| `renderer/planScene.ts`                 | 10.5 KB   |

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
- **Compatibility.** A previously published AV plugin still works against the shared Svelte runtime.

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

## Out of scope

- **Chunking the element.** It cuts initial load, not total bytes, and it ends single-file delivery of the IIFE. Treat it as a separate product decision.
- **A vanilla rewrite.** It cannot keep the API identical: `window.Triiiceratops.svelte`, `svelteInternal` and the `shared-svelte-runtime` capability would have to be retired. Decide it separately, after steps 1–4, against optimized Svelte. The `Toolbar` and `ViewerControls` slice is the natural pilot.
