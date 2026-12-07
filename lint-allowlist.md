# Lint / diagnostics allowlist

The quality gate is **zero warnings**: `eslint --max-warnings 0` and
`svelte-check --threshold warning` both run in required CI. This file
is the **only** sanctioned way to keep a specific diagnostic. Every entry must
carry:

- the **exact** diagnostic code,
- the **exact** file / target,
- a written **rationale**,
- a **behavior-test** reference proving the code is still correct,
- an **owner**,
- a **review date**.

Rules:

- **Wildcard / blanket suppressions are forbidden.** A bare `eslint-disable`
  (no rule names) fails lint via the local `local/no-blanket-eslint-disable`
  rule. `svelte-ignore` comments must name the exact code(s).
- Suppress at the **narrowest** scope: prefer an inline `svelte-ignore <code>`
  or a rule-named `eslint-disable-next-line <rule>` over a file- or project-wide
  setting. A project-wide `--compiler-warnings <code>:ignore` is allowed only
  when a per-line ignore is impossible (e.g. compiler directives) and only one
  file can emit the code.
- Generated code (`packages/core/src/lib/generated/`) is excluded from eslint
  and prettier **via config**, and is not an entry here.

---

## Active suppressions

### 1. `a11y_interactive_supports_focus`, `a11y_click_events_have_key_events` — `packages/ui/src/Select.svelte`

- **Codes:** `a11y_interactive_supports_focus`,
  `a11y_click_events_have_key_events` (Svelte compiler)
- **Mechanism:** two rule-named `<!-- svelte-ignore ... -->` comments on the
  `role="option"` element inside the listbox `{#each}`.
- **Rationale:** this is the ARIA combobox + `aria-activedescendant` pattern.
  The option elements are intentionally **not** individually focusable and carry
  **no** per-option keyboard handler: the combobox trigger (`role="combobox"`,
  `aria-activedescendant`, `onkeydown={onTriggerKeydown}`) owns all keyboard
  interaction, and the option's `onclick` is the pointer affordance only. Adding
  per-option `tabindex`/keyboard handlers would break the roving
  active-descendant model. False positive for this pattern.
- **Behavior test:** `packages/ui/src/Select.test.ts` — "drives its listbox from
  the combobox through aria-activedescendant".
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-07-18 · **Review by:** 2027-01-18

### 2. bare `console.warn` — `packages/plugin-sdk/src/register.ts` (duplicate-registration notice)

- **Code:** bare `console.*` in `packages/plugin-*/src/**`, banned by the plugin
  distribution-cleanup guard (`distribution-cleanup.guard.test.ts`).
- **Mechanism:** a `// triiiceratops-console-allow` marker comment on the
  preceding lines (the guard's documented, narrowly-scoped allow marker) —
  anchored to this exact site, not a blanket exception.
- **Rationale:** `register()` runs at page-registration time, before any viewer
  or `ViewerConfig` exists, so there is no `viewererror`/`pluginerror` channel to
  route to. When a second copy of a plugin (a different version) registers on the
  same page, the first-registration-wins rule silently ignores the newcomer; a
  one-time `console.warn` is the only way to make that page-level
  misconfiguration visible to the integrator. It lives once, in the SDK's
  `register.ts`, rather than in each plugin package.
  One further report-channel-first fallback carries the same marker and is
  covered by the same guard:
  `packages/plugin-annotation-editor/src/AnnotationStore.svelte.ts` (persistence
  fallback when the host supplied no `onPersistenceError`).
- **Behavior test:** `packages/plugin-sdk/src/register.test.ts` — duplicate
  registration keeps the first factory and warns; the plugin
  `distribution-cleanup.guard.test.ts` suites prove every other console site is
  gone.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-07-19 · **Review by:** 2027-01-19

### 3. Public-declaration `any` — IIIF resources crossing the raw-JSON boundary

- **Code:** public-`any` in emitted `.d.ts` (guarded by `scripts/check-public-api.mjs`)
- **File / target:** `api-reports/dts-any-allowlist.txt` — the machine-readable
  line list the gate reads. Each line is a normalized `any`-bearing public
  declaration (e.g. `manifestJson?: any` on the main `<TriiiceratopsViewer>`, plus
  the manifest / canvas / annotation accessors in `state/` and `utils/`, and the
  IIIF resource params on the image-download / pdf-export plugins).
- **Mechanism:** a single documented boundary, allowlisted per-line in the txt
  file rather than suppressed inline. The gate FAILS on any NEW public `any` that
  is not listed there.
- **Rationale:** the viewer hands out fetched IIIF resources (manifest / canvas /
  annotation) as the **raw JSON the publisher authored** — IIIF Presentation 2 or
  3 — and models that as `any`. These are STRUCTURAL exceptions at one boundary,
  not accidental leakage; narrowing them is a deliberate, recorded out-of-scope
  decision. The SDK ABI itself is `any`-clean. **Update protocol:** adding or
  removing a line requires
  regenerating the txt via `node scripts/check-public-api.mjs --write-allowlist`
  AND updating this entry's rationale/date in the same commit.
  **2026-07-31:** five lines were REMOVED (`dist/types/plugin.d.ts`'s
  `icon`/`panel`/`flyout`/`component` `Component<any>` fields). They were not
  IIIF-boundary `any`s at all — they were the Svelte-only `PluginDef` chrome
  path, deleted for 1.0. Nothing was added.
  **2026-07-31 (later):** ONE line was ADDED —
  `dist/framework/props.d.ts :: manifestJson?: string | Record<string, any>`.
  It is the same IIIF boundary as the already-listed
  `TriiiceratopsViewer.svelte.d.ts :: manifestJson?: any`, reached for the first
  time because `triiiceratops/react` is published,
  whose declaration graph includes the shared framework prop metadata. No new
  boundary and no new `any` — only a new public path to an existing one.
  **2026-07-31 (later still):** ONE further line was ADDED —
  `dist/vue/viewer.d.ts :: readonly type: PropType<string | Record<string, any>>`.
  Same IIIF boundary again, reached a third way: `triiiceratops/vue`, whose
  `defineComponent` inlines the runtime
  prop declaration (including `manifestJson`'s `PropType`) into the emitted
  component type. The other eight lines added with it are NOT this boundary
  and are recorded separately in entry 5.
  **2026-08-07:** the boundary's ORIGINAL
  justification — "`manifesto.js` is untyped" — is retired with the dependency.
  The entry is **not** retired with it: the same `any`s remain, for a different
  and now first-party reason. Canvases, manifests and annotations crossing the
  public boundary are raw IIIF JSON in **either** Presentation version, and a v2
  resource and a v3 resource do not share a declarable shape (`@id`/`images[]`
  versus `id`/`items[]`). A typed `Canvas` interface is out of scope for now;
  when one lands, this entry shrinks. Net line changes:
  FOUR REMOVED — `manifests.svelte.d.ts :: manifesto?: any` and
  `getManifest(manifestId: string): any`, `viewer.svelte.d.ts :: get manifest():
any`, and `types/config/search.d.ts :: manifest: any` — all four being members
  that returned the removed library object. SIX ADDED, all in the new
  `dist/utils/iiifParsing.d.ts`: exporting `getPaintingAnnotations` from a public
  entry point makes its whole module reachable, and the declaration report is a
  file-level rollup, so its five module siblings are listed too even though no
  `exports` path imports them. FOUR REWRITTEN in place, all pre-existing lines
  whose signatures tightened (`getCanvasChoices` and
  `getCanvases` now return `any[]` rather than `any`; `getCanvasLabel` gained
  `preferredLocale`) and one renamed (`search.d.ts :: manifest` →
  `manifestJson`).
  **2026-08-13:** THREE lines were
  ADDED, no removals, and none is a new boundary. Two are
  `dist/utils/paintingBodies.d.ts`'s `getImageService(resource: any)` and
  `unwrapSpecificResource(resource: any)`: exporting the body classifier
  (`isImageBody`, `paintingBodyAlternatives`, `isUnsupportedCanvas`) from a
  public entry point, so the AV plugin classifies canvases with core's own rule
  rather than a second copy, makes that module's whole declaration file
  reachable — the report is a file-level rollup. Both take a raw painting body,
  which is this boundary exactly. The third,
  `dist/utils/resolveCanvasImage.d.ts :: getVisibleViewerCanvases(...): any[]`,
  was added with its raw-canvas array return without recording the line; it is
  listed here rather than left to fail the gate on the next unrelated change.
  The temporal-offset type is declared alone in `utils/iiifTime.ts` precisely so
  the `iiifTargets` parsers — and `NormalizedIiifTarget`'s raw `selectors: any[]` —
  stay unreachable from any `exports` path. The same commit corrects the
  generator's `HEADER` constant in `scripts/check-public-api.mjs`, which still
  justified the boundary by `manifesto.js` (retired 2026-08-07) and cross-
  referenced a section title that no longer exists; regenerating had been
  reverting the checked-in file to that stale prose.
  **2026-09-05:** THREE lines REMOVED and
  TWO ADDED, no new boundary. Removing the obsolete positioned tile-source payload
  deleted `getCanvasTileSource` and `getCanvasTileSources`, and replaced them with
  `canvasPaintsImage(canvas: any)` — the same raw-canvas argument, now answering
  the renderability gate with a boolean. `getVisibleViewerCanvases` is rewritten in
  place only because its params type was renamed with the function that named it
  (`GetViewerTileSourcesParams` → `VisibleViewerCanvasesParams`) and lost the
  `getSelectedChoice` member that only the deleted function took, so the signature
  no longer spells an `Omit`; its `any[]` return is unchanged.
  **2026-09-11:** ONE line
  REWRITTEN, none added or removed. `registerManifest(manifestId, json: any)`
  became synchronous, so the allowlisted line's return type reads `void` where it
  read `Promise<void>`. The `any` is the same raw-manifest JSON at the same
  boundary; only the signature the gate keys on moved.
- **Behavior test / gate:** `scripts/check-public-api.mjs` (run via
  `pnpm api:check` in required CI) — fails the build on any non-allowlisted
  public `any`.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-07-19 · **Updated:** 2026-09-11 · **Review by:** 2027-01-19

### 4. `@ts-expect-error` (TS2307) — `packages/core/src/lib/framework/registration.ts`

- **Code:** `ts(2307)` "Cannot find module `../triiiceratops-element.js`",
  suppressed by a single inline `@ts-expect-error` with a description.
- **File / target:** the one dynamic `import('../triiiceratops-element.js')` in
  `createViewerElementRegistrar`'s default loader. Nothing else in the repo
  suppresses this code.
- **Mechanism:** inline `@ts-expect-error` — the narrowest possible scope, and
  self-invalidating: if the module ever becomes resolvable, TypeScript reports
  the unused directive and `pnpm --filter triiiceratops check` fails.
- **Rationale:** the framework substrate must load the SELF-CONTAINED element
  bundle by relative specifier, so a consumer's bundler resolves it inside the
  installed package with no self-reference and no export condition to configure.
  That artifact — `dist/triiiceratops-element.js` — is emitted by
  `build:element`, which runs AFTER the `build:lib` step that compiles this
  module, so it has no counterpart in `src/` and cannot be typed there.
  Alternatives were rejected: a hand-written `src/lib/triiiceratops-element.d.ts`
  shim would ship a misleading declaration next to a real artifact, and a
  non-literal specifier would make the import unanalyzable, so a consumer's
  bundler could not resolve it at all.
- **Behavior test / gate:** `packages/core/scripts/check-element-artifact.mjs`,
  appended to `build:element`, parses the built
  `dist/framework/registration.js`, requires it to still contain a relative
  dynamic import, and fails the build if the file that import resolves to is
  missing. `packages/core/src/lib/framework/registration.test.ts` covers the
  registrar itself through its injected `load` seam.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-07-31 · **Review by:** 2027-01-31

### 5. Public-declaration `any` — Vue's own component typing in `triiiceratops/vue`

- **Code:** public-`any` in emitted `.d.ts` (guarded by `scripts/check-public-api.mjs`)
- **File / target:** eight lines in `api-reports/dts-any-allowlist.txt` under
  `dist/vue/viewer.d.ts` and `dist/vue/context.d.ts`:
    - the six derived emit-handler props
      (`onStateChange`, `onCanvasChange`, `onManifestChange`, `onChoiceChange`,
      `onPluginError`, `onViewerError`), each typed `(detail: …) => any`;
    - the trailing `…, true, {}, any>` type argument of the two `DefineComponent`
      types (`TriiiceratopsViewer`, `ViewerProvider`).
- **Mechanism:** allowlisted per-line in the same machine-readable txt file the
  gate reads. No inline suppression exists or is possible — these declarations
  are emitted by `tsc`, not written by hand.
- **Rationale:** every one of these `any`s originates inside Vue's own public
  type machinery and is not reachable from this repository's source. Vue's
  `EmitsToProps` maps an `ObjectEmitsOptions` entry to
  `(...args: P) => any` — the RETURN type is hard-coded `any` in
  `@vue/runtime-core`, while the PAYLOAD types are fully typed and are asserted
  by `packages/core/src/lib/vue/types.test.ts` (`EmitParams<'onPluginError'>` is
  exactly `[PluginError]`, and so on). The trailing `any` is likewise a fixed
  type argument of Vue's exported `DefineComponent` alias. Eliminating them
  would mean either hand-writing the component's declaration — which would
  desynchronize from the runtime `props`/`emits` objects Vue actually reads —
  or abandoning `defineComponent`, which the authoring constraint
  (plain `.ts`, `h()` + `defineComponent`, no `.vue` files) rules out. They are
  a single documented boundary at the Vue seam, exactly parallel to the
  raw-IIIF-JSON boundary in entry 3. **Update protocol:** same as entry 3 —
  regenerate the txt via `node scripts/check-public-api.mjs --write-allowlist`
  AND update this entry in the same commit.
- **Behavior test / gate:** `scripts/check-public-api.mjs` (run via
  `pnpm api:check` in required CI) — fails the build on any non-allowlisted
  public `any`. Payload typing is pinned by
  `packages/core/src/lib/vue/types.test.ts`, which `pnpm --filter triiiceratops check`
  runs through `tsc`.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-07-31 · **Review by:** 2027-01-31

### 6. `svelte/prefer-svelte-reactivity` — plain `Set`/`Map`/`Date` deliberately kept out of reactivity

- **Code:** `svelte/prefer-svelte-reactivity` (eslint, `eslint-plugin-svelte`)
- **Mechanism:** rule-named `eslint-disable-next-line` comments, one per
  declaration, each carrying its own one-line reason at the site. Every current
  site:
    - `packages/plugin-annotation-editor/src/mount.svelte.ts` — the one-time
      context `Map` handed to Svelte's `mount()`.
    - `packages/plugin-annotation-editor/src/AnnotationStore.svelte.ts` — two
      `new Date()` values stringified on the next line.
    - `packages/plugin-av/src/stages.svelte.ts` — the stage ledger (canvas id →
      stage + claim), which nothing renders from: the panel renders from the
      `views` snapshot the manager publishes; and a function-local `Map` built
      and discarded inside one manifest diff.
- **Rationale:** the rule assumes a collection or `Date` in a `.svelte`/`.svelte.ts`
  module is state something renders from, and prescribes the reactive equivalent.
  None of these are: each is a function-local temporary, a one-shot value, or a
  ledger nothing renders from, and reactivity on any of them is unobservable
  overhead.
- **Behavior test:** `packages/plugin-av/src/activation.test.ts` — "activation
  and the canvas claim" covers the stage ledger: it re-scans when the manifest
  changes, drops the stage of a canvas that leaves between scans, and releases
  every claim when the activation is torn down. The function-local temporaries
  and one-shot values have no observable behaviour to pin.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-08-08 · **Review by:** 2027-02-08

### 7. bare `console.warn` — `packages/plugin-image-export/src/Panel.svelte` (cross-origin refusal)

- **Code:** bare `console.*` in `packages/plugin-*/src/**`, banned by the plugin
  distribution-cleanup guard (`distribution-cleanup.guard.test.ts`).
- **Mechanism:** a `// triiiceratops-console-allow` marker comment on the
  preceding lines — anchored to this one site inside `describeFailure`, reached
  only when a download failed _and_ the failure was classified as an image
  server refusing cross-origin reads.
- **Rationale:** this is the one failure the viewer is blamed for and did not
  cause, and the console is where the blame is already being assigned: the
  browser logs its own `Access-Control-Allow-Origin` error for the request before
  any of our code runs, and that message reads exactly like a viewer bug. The
  structured `pluginerror` channel still carries the failure (a host that handles
  it needs nothing from here), and the reader sees the localized
  `image_download_error_not_allowed` message in the panel — but neither appears
  next to the browser's own error in the console, which is where an integrator
  looks first. One line there, at most once per download attempt, is what stops
  the wrong conclusion. It also records what cannot be inferred from the browser
  error alone: that the images render fine because _painting_ an image needs no
  cross-origin permission while reading its pixels back does, so "it displays but
  will not download" is expected rather than contradictory.
- **Behavior test:** `packages/plugin-image-export/src/exportImage.test.ts` —
  `isCrossOriginImageFailure` pins which failures reach this branch (each
  engine's fetch wording and a tainted-canvas `SecurityError`) and which
  deliberately do not (404s, missing images, ordinary `TypeError`s), so the warn
  cannot fire for a failure somebody can actually fix.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-08-11 · **Review by:** 2027-02-11

### 8. bare `console.warn` — `packages/plugin-av/src/degradation.ts` and `packages/plugin-av/src/sequencer/segments.ts` (manifest degradation warnings)

- **Code:** bare `console.*` in `packages/plugin-*/src/**`, banned by the plugin
  distribution-cleanup guard (`distribution-cleanup.guard.test.ts`).
- **Mechanism:** `// triiiceratops-console-allow` marker comments on the
  preceding lines, at five call sites — four in `degradation.ts` and one shared
  `warn` helper in `sequencer/segments.ts`, which is in the lazily-loaded
  sequencer chunk precisely because nothing eager may reach the segment map. The `warnOnce` helper is guarded by one
  `WeakSet` of canvas JSON per reason, so at most one line is emitted per canvas
  per reason per manifest; `warnAboutUnreadableWaveform` is guarded by a `Set` of
  URLs already announced, so one broken waveform publish emits one line however
  many canvases link it; `warnAboutUnloadableCaptionTrack` is guarded the same
  way, so one caption file supplemented onto several canvases announces once;
  `warnAboutUnloadableHlsChunk` is guarded by a flag, so a
  dist hosted without its chunks emits one line per page rather than one per
  canvas. The segment map's three normalization warnings — a body with no `t=`
  window, overlapping windows, a gap — are each latched by a flag over the
  whole build, so each is emitted at most once per map build, which happens
  once per composed canvas.
- **Rationale:** this is the developer-console half of the AV degradation
  contract: a manifest shape the viewer renders less than fully —
  time-based media placed into part of a canvas rect, `t=` windows that do not
  tile a composed canvas's duration cleanly, or linked waveform data that is neither audiowaveform format
  (a lane that seeks but shows no waveform), or a caption track the browser
  refused (almost always a VTT served cross-origin without CORS, which leaves
  the reader no captions toggle at all) — must announce what it did not honour,
  to the curator who wrote the manifest. The hls.js chunk line serves the
  same audience for the packaging half of that contract: the dist is a directory,
  and an `iife.js` copied away from its chunks degrades HLS canvases to "can't
  play" with no other trace. It is deliberately not a structured channel: it is not a
  viewer error and not a plugin error, and routing it to `pluginerror` would make
  an honest degraded render look like a failure to every host that handles that
  channel. It is deliberately not debug-gated either, unlike core's own
  unreadable-canvas warning it is modelled on: the audience is a curator
  evaluating whether their manifest works, who has no reason to have turned
  `debug` on, and the `WeakSet` already bounds the output to one line per
  offending canvas.
- **Behavior test:** `packages/plugin-av/src/activation.test.ts` — "the
  degradation contract" pins that the spatially-targeted
  (`0489-multimedia-canvas`) vendored recipe produces exactly one warning, that
  the composed one (`0064-opera-one-canvas`) now produces NONE because it plays
  through as one work, and that an ordinary single-body video canvas
  (`0003-mvm-video`) produces none, so the warn cannot fire for a manifest that
  rendered fully; the same file's "unreadable waveform data" cases pin one line
  per URL and none for data that parses. `sequencer/segments.test.ts` pins one
  line per normalization case — including "says it once however many bodies
  claim no window", which is the stated per-build bound asserted rather than
  assumed — and silence for a cleanly tiled canvas.
  `degradation.test.ts` — "an hls.js chunk
  that will not load" pins one line per page, and "a caption track that will not
  load" pins one line per URL.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-08-13 · **Review by:** 2027-02-13

### 9. `svelte/no-svelte-internal` — `packages/core/src/lib/shared-svelte-runtime.test.ts` (the shared Svelte runtime's parity test)

- **Code:** `svelte/no-svelte-internal` (eslint, `eslint-plugin-svelte`)
- **Mechanism:** one rule-named `eslint-disable-next-line` on the single
  `import … from 'svelte/internal/client'` statement in the repo.
- **Rationale:** core publishes a hand-curated shared Svelte runtime on
  `window.Triiiceratops` (`SharedSvelteRuntime`) so first-party plugins released
  from this repo need not bundle their own (13.24 KB gzip against 1.51 KB shared,
  measured on a representative transport). Core does not depend on Svelte, so
  `shared-svelte-runtime.ts` reimplements the curated helpers. The parity test is the one place that imports Svelte's real
  helpers, as the reference the reimplementation is compared against: it compiles
  a component with the installed Svelte, runs it on both, and requires identical
  DOM, `bind:this` calls and teardown. Third-party authors are still told to
  bundle their own runtime (`/docs/plugin-authoring/`). When Svelte 6 moves or
  removes these helpers, this test and the plugin build fail loudly.
- **Behavior test:** `packages/core/src/lib/shared-svelte-runtime.test.ts` —
  asserts the fixture exercises exactly the curated helper set and that it
  mounts, binds and unmounts identically on both runtimes;
  `packages/core/tests/av-video.spec.ts` loads the built element and AV IIFEs on
  one page; `packages/plugin-av/scripts/check-shared-runtime.mjs` fails the
  plugin build if its IIFE needs a helper outside the curated set.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-12-06 · **Review by:** 2027-06-06

### 10. bare `console.error` — `packages/plugin-av/src/sharedRuntimeGate.ts` (the version-skew gate)

- **Code:** bare `console.*` in `packages/plugin-*/src/**`, banned by the plugin
  distribution-cleanup guard (`distribution-cleanup.guard.test.ts`).
- **Mechanism:** `// triiiceratops-console-allow` marker comments inside the
  generated gate source, one per call site. The gate emits at most ONE line per
  page load and then returns.
- **Rationale:** this is the diagnostic of a bundle that has no core to report
  through. The plugin's IIFE consumes core's shared Svelte runtime rather than
  bundling one, so its compiled components dereference
  `window.Triiiceratops.svelteInternal` at module scope — before any structured
  channel exists, and before `definePlugin`'s activation-time negotiation can
  refuse anything. Without this gate the two real failure modes are a bare
  `ReferenceError: Triiiceratops is not defined` (core absent, or loaded after
  this script) and a bare `TypeError: s.from_html is not a function` (core too
  old, or core's shim lacks a helper this build needs), both thrown ahead of registration,
  leaving the host's `plugins.get(...)` returning `undefined` with nothing to
  explain it. There is no channel to route this to: `pluginerror` and
  `viewererror` are reached through the very namespace that is missing.
- **Behavior test:** `packages/plugin-av/src/sharedRuntimeGate.test.ts` evaluates
  the generated gate source against a page with no core, a core sharing no
  runtime, and a core whose helper was renamed, and pins that each emits exactly
  one diagnostic naming the cause, throws nothing, and does not let the bundle
  body run; `packages/plugin-av/scripts/check-shared-runtime.mjs` fails the build
  if the built IIFE ever ships without the gate.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-08-13 · **Review by:** 2027-02-13

### 11. `svelte/no-at-html-tags` — `apps/site/src/lib/Search.svelte` (the Pagefind excerpt)

- **Code:** `svelte/no-at-html-tags` (eslint, `eslint-plugin-svelte`)
- **Mechanism:** one rule-named `eslint-disable-next-line` on the single
  `{@html result.excerpt}` in the results list. Nothing else in the application
  uses `{@html}`.
- **Rationale:** the rule's hazard is untrusted markup reaching an HTML sink.
  There is no untrusted markup here: the excerpt is Pagefind's, built at build
  time from this site's own pages, and Pagefind escapes the page text it draws
  from and adds exactly one element of its own — the `<mark>` around the matched
  words. Rendering it as text instead would print those tags at the reader; the
  highlight is the only reason an excerpt is shown rather than a title. The
  index is a build artefact of this repository, so a hostile excerpt would mean
  a hostile page already in the tree.
- **Behavior test:** `apps/site/tests/search.spec.ts` drives the real field
  against the served built tree; its spec "searching reaches nothing but this
  origin" pins that a query fetches only same-origin index files, and "a result
  lands on a page that exists" pins where a result leads.
  `apps/site/tests/unit/search-index.test.ts` pins what the indexer is allowed
  to put in the index in the first place.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-08-28 · **Review by:** 2027-02-28

### 12. `a11y_no_static_element_interactions` — `packages/plugin-annotation-editor/src/DrawingLayer.svelte`

- **Code:** `a11y_no_static_element_interactions` (Svelte compiler)
- **File / target:** two `<div>`s in the drawing layer's markup — the
  `.drawing-surface` root, and the `.edit-shape` box drawn around the annotation
  under edit. Nothing else in this package suppresses this code.
- **Mechanism:** two rule-named `<!-- svelte-ignore ... -->` comments, one
  immediately above each element.
- **Rationale:** neither `<div>` is the interactive element; each is a
  hit-testing surface whose keyboard path lives elsewhere, and giving either one
  a role would add an accessible node over pixels that already have one.
  `.drawing-surface` takes pointer events only while a tool is armed (ADR 0020),
  and creation from the keyboard never goes through it: the panel's tool
  `<button>` is what places a default shape, so a role and a `tabindex` here
  would put an unnamed tab stop over the whole image for no gesture. Inside
  `.edit-shape`, every control point IS a real `<button>` with an accessible
  name — the move affordance and each handle or vertex — and the container
  carries the pointer handlers only because which control point a pointer
  reached is decided by `handleAtPoint` rather than by document order (on a
  small shape the handles overlap and the topmost is not the nearest), and the
  `onkeydown` only because a nudge with one of those buttons focused bubbles to
  it. Adding `role`/`tabindex` to the container would give the shape a second,
  duplicate accessible name beside its own move button.
- **Behavior test:** `packages/core/tests/annotation-editor-drawing.spec.ts` —
  "every handle is a focusable element with an accessible name" and "every
  persisted annotation is focusable and labelled while the editor is open" pin
  that the control points are reachable and named; "an armed drag draws instead
  of panning, and the image does not move" pins the surface's one pointer
  behavior.
- **Owner:** David Flood <david_flood@fas.harvard.edu>
- **Recorded:** 2026-09-10 · **Review by:** 2027-03-10
