# triiiceratops

## 1.8.0

### Minor Changes

- 5b1ede6: Plugins can handle requests for `info.json` and tiles with `viewerState.setImageFetch()`, for example to add a token.

## 1.7.2

### Patch Changes

- b340024: Include visible text in the accessible names of the canvas position button, gallery thumbnails and sequence picker.

## 1.7.1

### Patch Changes

- 5eb7031: Stop the Svelte wrapper logging a `shadowrootmode` warning when it mounts in the browser.

## 1.7.0

### Minor Changes

- 661abdc: Deprecate `triiiceratops/style.css`: every viewer styles its own shadow root, so the file now ships empty and will be removed in the next major version.
- 36ecd2a: Deprecate the runtime `ViewerState`, `ManifestsState`, `manifestsState` and `VIEWER_STATE_KEY` exports of `triiiceratops/svelte` and keep support for preregistered manifests. Read `bind:viewerState` in an effect once defined and prefer `manifestJson` for inline data.
- a78436b: Server-render a themed loading shell with Declarative Shadow DOM in the Svelte, React and Vue wrappers. The shell exposes CSS parts, and Svelte consumers can defer automatic registration with `autoRegister`.
- 1979f2f: Plugin API 1.7 retires the optional `shared-svelte-runtime` capability and the `window.Triiiceratops.svelte` and `svelteInternal` helpers. Upgrade `@triiiceratops/plugin-av` together with core if you use AV 1.1.3 or earlier.
- 3ab2641: The viewer no longer bundles Svelte, making the element about 21% smaller (roughly 112 to 89 KB gzip). `triiiceratops/svelte` is now a thin wrapper around `<triiiceratops-viewer>` with the same exports and props.
- a78436b: `triiiceratops/svelte` renders the viewer inside the custom element's shadow root, so page CSS no longer reaches the viewer or plugin panels. Install panel CSS with `context.styles.install` or add `<svelte:options css="injected" />` to each styled Svelte component.
- 1979f2f: Add `triiiceratops/ui`, the reactive DOM toolkit core renders with, also published on `window.Triiiceratops.ui` behind the new `shared-ui` capability in plugin API 1.7. Native selects get a themed picker where the browser supports it, and text buttons, panel headers, metadata headings and thumbnail labels regain their intended typography.

### Patch Changes

- 2230c64: Secondary, placeholder, alert and error text now paints in a theme's content colour instead of being dimmed or tinted, focus rings and selection marks use contrast-checked colours with a two-tone ring over the image, and media progress and playheads stay distinct in every theme. Annotation and search result rows no longer nest buttons, unnamed controls are labelled, a closed toolbar leaves the tab order and passes focus between its toggles, select labels clear the 24px target minimum, and the select arrow follows right-to-left text.
- 25a30c7: Round toolbar buttons now stay circular on touch screens.
- 01c2f95: Fix blurry pages at initial zoom when a IIIF image service supports resizing but lists only widely spaced tile resolutions.

## 1.6.0

### Minor Changes

- 918a826: PDF and image exports place each painting image in its annotation target box and apply `ImageApiSelector` crops, rotation and mirroring, with PDF pages at the canvas aspect ratio. Painting targets with `xywh=percent:` and `square` selector regions now resolve, and export requests no longer ask an image server to upscale past a region.

## 1.5.1

### Patch Changes

- 7bd8ef5: Shrink the element bundle by about 1 KB gzip and reach the first tile sooner. Viewer elements now share one adopted stylesheet instead of each rendering its own `<style>`, except on pages that publish a CSP nonce; a `<style>` a host adds to the shadow root no longer wins equal-specificity ties with core rules.
- 4d83b9c: Cut wasted work: hovering no longer repaints, closed toolbar menus render no rows, and continuous-mode navigation no longer rebuilds every canvas. The thumbnail gallery mounts only the thumbnails near its viewport, and each thumbnail now takes its canvas's declared aspect ratio.

## 1.5.0

### Minor Changes

- 26a0f96: Write and restore the reader's Choice picks in content states as a `ChoiceState` on a `SpecificResource` target. The AV plugin's codec fallback is no longer recorded as a pick.

## 1.4.1

### Patch Changes

- 2ff3224: Wait for container resizing to stop before firing `subscribeSettled()` (and `write-content-state-to-url`), and never report `viewportBounds` or a settled view while the viewer surface has zero size. A viewer hidden and shown again keeps its view instead of refitting.

## 1.4.0

### Minor Changes

- 891d922: Add `captureViewTarget`, `serializeContentState`, and `viewerState.subscribeSettled()` so a host can write the current view, AV playhead included as `#t=`, out as a content state once it comes to rest, without throttling. Script-tag pages get the same helpers on `Triiiceratops.contentState`.
- 1fd7942: Set `content-state-url-param` (or `contentStateUrlParam`) to let multiple viewers read and write their own URL state. The default is `iiif-content`.
- 1fd7942: With `write-content-state-to-url` on, a URL content state for the host's own manifest now restores its canvas, region and time on reload, even when `manifest-id`, `canvas-id` or `initial-canvas-region` is set. A URL content state for a different manifest is ignored when the host names one.
- 1fd7942: Opt in to sharing settled canvas, region, and paused playhead views through `write-content-state-to-url` or `writeContentStateToUrl`.

## 1.3.2

### Patch Changes

- c4c95b0: Keep annotation connector lines attached when the host page scrolls, and move them in the same frame as the image instead of one frame behind.

## 1.3.1

### Patch Changes

- 1296b91: Keep spaces typed into an annotation's note while a drawing tool is armed in the custom element, and show newly saved annotations after the reader has hidden or shown annotations from the panel. Stop throwing `state_unsafe_mutation` when the manifest changes while a transport control has focus.

## 1.3.0

### Minor Changes

- 15b89b9: Add quarter-turn view rotation (`viewportRotation`, `setViewportRotation`, `subscribeSurfaceKey`) and Image Tools rotate buttons with `R`/`Shift+R` shortcuts.

## 1.2.3

### Patch Changes

- 5564b6f: Search hits now appear while the annotations panel is closed. Closing the search panel by any route hides its hits, and reopening it restores them.

## 1.2.2

### Patch Changes

- 1a62a36: The canvas number in the nav now opens a list of all canvases, plugin dropdowns fill in options that load late, and `subscribe` no longer forces a flush that could break Svelte's `experimental.async`. Svelte peers now start at 5.29 for core and 5.57.2 for plugins, and the SDK also accepts vitest 3.

## 1.2.1

### Patch Changes

- bdbe022: The thumbnail gallery now scrolls only itself to reveal the active canvas, instead of also scrolling the host page.

## 1.2.0

### Minor Changes

- 7680539: The `<triiiceratops-viewer>` element is about ~3% smaller and loads/paints the first tile sooner. No breaking changes Plugins now ship `svelte`-condition builds that share the host's Svelte runtime, and the PDF export IIFE loads pdf-lib from a separate chunk (105 KB, down from 543 KB).

## 1.1.0

### Minor Changes

- 25d722e: Initial IIIF Presentation 4 support.

## 1.0.4

### Patch Changes

- 23de5f3: Export `ViewerConfig` from the main and `/svelte` entries; it was only reachable from `/react` and `/vue`.

## 1.0.3

### Patch Changes

- 0be4a02: Add audio/video annotation indicators to the transport, stabilize canvas info
  popover positioning, and disable annotation connectors on mobile.

## 1.0.2

### Patch Changes

- f10b978: place all panels on bottom on mobile widths

## 1.0.1

### Patch Changes

- 8680fee: Thumbnail navigation and `no-nav` ranges in the structures panel (cookbook
  0229), toolbar menu button placement on touch devices, tooltip visibility at
  the far left edge, and a single shared media time parser/formatter
  (`formatMediaTime`) in place of the duplicated implementations.

## 1.0.0

### Major Changes

- 34742cb: Triiiceratops 1.0. The viewer ships one first-party renderer, opens audiovisual
  canvases as well as images, and its public surface is settled.

    #### The renderer is core's own

    **OpenSeadragon is gone.** The image surface is core's own API on `ViewerState`
    — viewport commands and queries, `canvasToScreen`/`screenToCanvas`,
    `setImageAdjustments`, `setViewportInset`, `subscribeFrame`,
    `subscribeSurfaceTap`, `registerOverlayLayer`, `registerPaintLayer`. `osdViewer`,
    `notifyOSDReady`, `openSeadragonConfig` and the `osd@5` capability are removed;
    readiness is `rendererReady` / `whenRendererReady`.

    Multi-canvas rendering arrives with it: facing pages, composite canvases,
    `Choice` selection, IIIF v2 `viewingHint`, and a `continuous` mode that opens an
    800-folio manuscript in O(1) requests.

    A canvas with a duration and no picture is laid out as a **lane** rather than as
    a page: with nothing to declare a rect — no dimensions, no image to reflow from,
    no companion Canvas — a bare audio canvas takes the surface's own shape instead
    of the square that stands in for an unknown shape, so a lone recording opens as
    a timeline filling the viewer. Where such a canvas is the whole world, zoom and
    pan are purely temporal: the floor is the fit (the whole recording, full width),
    zooming in widens the rect while the waveform stays full height, and the centre
    is pinned vertically so the reader pans only along time. `PlannerCanvas` carries
    the Canvas's declared `duration` for that decision, and
    `PlanWorldInput.surfaceAspect` is the container shape that rung reads.

    **The zoom ceiling stops short of magnified blur, and is now configurable.** The
    default is 8x the whole-canvas fit rather than 128x: because the fit falls as the
    source grows, the factor buys a large scan the depth it deserves — an
    8000-pixel folio fitted into an 800-pixel viewport still reaches about 1:1 —
    while a modest image stops at 8x its own pixels instead of the 100x the previous
    ceiling allowed. `ViewerConfig.renderer.maxZoomFactor` overrides it; a factor of
    1 or less is refused and takes the default, the same way `zoomPerClick` refuses
    one.

    **A static level-0 tile tree renders even when it spells its whole-image
    derivative the other legal way.** The base level of such a pyramid is one tile
    covering the whole image, and the trees in the wild disagree about what to name
    that file: `vips dzsave --layout iiif3` — and so every page `mkiiif` generates —
    writes only `full/{tw},{th}`, while CSNTM is split against itself, its 𝔓3 tree
    answering both spellings and its 𝔓40 tree only the explicit region
    `0,0,{w},{h}/{tw},{th}`. The whole-image request is now spelled with the
    canonical `full` region, which Image API 3.0 §4.8 names as canonical for exactly
    this reason — a static file tree "will have only a single URI at which the
    content is available" — and which every OpenSeadragon-based viewer already sends.
    The explicit region is carried as the tile's fallback, scoped to the service, so
    one 404 settles it for every whole-image request that tree receives. A
    `vips`-generated tree previously painted nothing at all: `tiles` alone is enough
    to derive its levels, but its base level 404'd and the finer levels never covered
    the gap.

    #### Audiovisual canvases

    New core seams for non-image content: `claimCanvas`/`isCanvasClaimed`/
    `claimedCanvases`, `canvasSize`, and a shared painting-body classifier
    (`isUnsupportedCanvasFor`, `isImageBody`, `paintingBodyAlternatives`,
    `companionPaintable`) so audiovisual canvases degrade honestly instead of hitting
    the image pipeline. `@triiiceratops/plugin-av` is the first-party claimant built
    on them.

    Playback controls live in the viewer's control bar via the media-agnostic
    `transport-chrome` seam, and the whole bar idle-hides over a claimed canvas
    (`IDLE_CHROME_DELAY_MS`, `canIdleHide`).

    `ViewerState.chromeInset` reports the edges of the surface core's own control bar
    is covering while it shows — the mirror of `viewportInset`, which is a plugin
    telling core where not to fit. Core writes it from the bar; there is no mutator,
    and every edge is zero while the bar idle-hides.

    `parseIiifTime` is exported publicly and on the `window.Triiiceratops.core`
    namespace, so a claimant reads media-fragment times through core's parser.

    #### Chrome
    - **Every button in the control bar now has a hover tooltip.** The zoom and
      canvas-navigation buttons were the only chrome in the viewer without one — the
      toolbar's buttons and the transport's play, mute, captions and transcript
      controls all had them, so the bar labelled some of its controls and not others.
      Tooltips point away from the edge the bar is docked to, as the transport's
      already did, and the trailing button's bubble is anchored to its own end edge
      so it is not clipped by the viewer border. `Zoom In` and `Zoom Out` were
      hardcoded English accessible names and are now translated, since the tooltip
      makes them visible text.
    - **The control bar gets a fit-to-viewer button**, to the right of the zoom pair,
      and `ViewerState.fitView()` behind it. It re-frames what the reader is looking
      at — the laid-out world, or in `continuous` mode the canvas their viewport is
      over — which is what the `0`/`Home` key has always done and what the canvas
      surface's accessible name has always advertised. Reaching for the existing
      `fitCanvas()` here would have been wrong: naming a canvas is a request to
      TRAVEL to it, so after a scroll in `continuous` mode it returns the reader to a
      folio they left behind, and in `paged` mode it fits one page of a two-page
      spread. Refitting is the opposite request, so it names nothing. The parity rule
      puts the same command on `ViewerState` that the chrome's own button uses.
    - The floating thumbnail gallery and the drag-a-URL drop are removed; the gallery
      is always docked and gets a toolbar placement picker. `gallery.draggable`/
      `width`/`height`/`x`/`y`, `dockPosition: 'none'` and `enableDragDrop` are gone,
      along with the state members behind them. The two gallery toolbar buttons
      collapse into one.
    - The transport's panel control is named for what the current canvas actually
      offers, so a button labelled "Transcript" never opens a panel holding only
      notes; a canvas offering neither leaves the control out and never fetches the
      panel's chunk. The transport's buttons carry the toolbar's own hover tooltips,
      and the annotations action is left out of the toolbar on a claimed canvas.
    - The AV panel opens at the viewer's full height.
    - Closing a panel docked on the same side as a side-positioned toolbar animates
      in one step rather than two.
    - Every selector in the chrome shares one surface: the toolbar's flyouts and the
      transport's caption-track list are the same glass panel, row metrics and
      selected-row fill, from a new shared layer in the published stylesheet
      (`.tri-menu`, `.tri-menu-surface`, `.tri-menu-item`).

    #### Four themes, and a named default

    Four themes ship, and a viewer with no `theme` now paints `light`.

    The stylesheet had a fifth palette that nothing could name. `themes.css` carried
    a `prefers-color-scheme: dark` block that survived the removal of Tailwind and
    daisyUI still holding daisyUI's indigo primary and cooler neutral, and its light
    half had drifted from `[data-theme="light"]` by a button radius. Because no name
    selected it, nothing rendered it deliberately, the theming reference never
    documented it, and `check-contrast.ts` — which walks the four named themes —
    never measured its contrast.

    So the block is gone and the defaults block is now `light`'s own values, token
    for token, with `theme/defaults.test.ts` holding the two together and asserting
    the stylesheet declares exactly the themes `BUILTIN_THEMES` names.

    **What changes for a deployment:** a viewer that sets no `theme` used to follow
    the reader's `prefers-color-scheme` — and, in dark, to paint a palette nobody
    designed. It now paints `light` whatever the reader prefers. Which scheme a
    reader sees is the host page's decision rather than the component's: a component
    that turned dark inside a light page overrules the page it sits in, and a media
    query has no answer while a host prerenders. Following the reader stays one line
    where a page wants it:

    ```svelte
    <TriiiceratopsViewer
        manifestId="…"
        theme={prefersDark.current ? 'dark' : 'light'}
    />
    ```

    A deployment that named a theme, or that sets its own tokens through
    `themeConfig` or CSS variables, is unaffected.

    #### Cookbook coverage

    Four more IIIF Cookbook recipes render, and the public surface they needed grows
    with them.
    - **Content state (recipes 0466, 0485).** An `iiif-content` payload is now read in
      both spellings the specification permits: JSON as it stands, and JSON put
      through `encodeURIComponent` before base64url, which is how the Cookbook
      publishes its own examples. Which spelling a payload uses is decided by
      attempting the parse rather than by looking for a percent sign, so a `%` inside
      a legitimate JSON string value no longer provokes a second decode.
    - **Multilingual annotation bodies (recipe 0346).** A `Choice` body renders the
      one item matching the reader's language — exact tag first, then the primary
      subtag, then the manifest's own item order, which is how the recipe has authors
      express preference. `extractBody`, `parseAnnotation` and `parseAnnotations`
      take a trailing optional `locale`; the unselected alternatives are dropped
      silently, because that is a Choice behaving as designed.
    - **Annotation bodies that are external resources (recipe 0258).** A body tagging
      a region with an authority record rather than a phrase — a `SpecificResource`
      whose `source` is a URI, carrying no text — is followable instead of blank. The
      rendered body type is now exported as `AnnotationBody` and carries an optional
      `href` alongside `value`, kept apart from it so no consumer prints a bare URI
      as prose. Only an absolute `http`/`https` identity is admitted: a `javascript:`
      or `data:` source is refused where the body is parsed, not where it is
      rendered.
    - **Ranges that target canvas regions (recipe 0025).** A structure item naming an
      `xywh` region — the articles of a newspaper page — navigates to that region
      rather than to the whole canvas. `StructureNode` gains a `canvasRegions` array,
      index-aligned with `canvasIds` and `canvasTimes` so the spatial and temporal
      halves of a target stay in step; it is required, on a type core produces rather
      than one a consumer constructs. `ViewerState` gains `navigationRegion` and
      `takeNavigationRegion(canvasId)`, and `setCanvas` a third optional `region`
      parameter. The region is consumed rather than standing, so it cannot outlive
      the navigation that supplied it and spring on a later canvas.

    #### Rich text

    IIIF rich text is rebuilt from IIIF's own allowlist through a single seam and
    `dompurify` is dropped; search excerpts render as text nodes rather than raw
    HTML.

    #### Extension surface

    `window.Triiiceratops` publishes core's Svelte runtime and a curated `core`
    utility set for first-party IIFEs. Plugin API 1.0.0 → 1.6.0 across five declared
    capabilities.

    `MULTI_CANVAS_GAP` is replaced by a `gap` option on `getCanvasDisplayLayouts`
    (exported from `triiiceratops/image-export`).

    Core's deprecated `triiiceratops:annotation-editor:request-edit` window
    `CustomEvent` is removed. It was deprecated in `1.0.0-rc.36`, had no listener,
    and in-viewer edit coordination is the per-viewer `annotationEditBus` channel.

    #### Fixes
    - **A canvas was framed at the corner of the viewer in the built element only.**
      The self-contained element builds minified with terser's `pure_getters`, which
      treats reading a property as free of side effects — untrue of a Svelte 5
      `$derived`, which is subscribed to by being read. Effects that named a
      dependency as a bare read lost it to dead-code elimination, so a claimed
      audiovisual canvas whose companion geometry arrived after its world never
      received its opening fit: the picture landed half off the top-left of the
      surface, and pointer gestures over it missed the renderer entirely. The
      development server, which does not minify, was unaffected — so this only ever
      reproduced through `dist`.
    - **A configured `search.query` is resolved against the manifest it arrived
      with.** A host that changed the manifest and the query in one update applied
      the config while `setManifest` was still in flight, so the search went to
      whichever service the OUTGOING manifest declared — or to none — and answered
      "no results" for a query the reader could then run by hand and watch succeed.
    - **A navigation carrying a region to the canvas already showing now frames it.**
      A IIIF Content State dropped onto the viewer, or a table-of-contents entry
      pointing into the open leaf, changes no canvas, no spread and no Choice, so the
      renderer found nothing owed and left the region unspent until some later
      navigation moved the reader.
    - **A content state delivered as a bare manifest URI no longer refetches the
      manifest under its declared `id`.** A Manifest served at one URL and declaring
      another is legal and common — `mkiiif` writes `manifest.json` beside an
      `index.html` and gives the Manifest the directory's URI — and the second fetch
      returned that HTML page and failed to parse. The document already in hand is
      handed to the manifest load instead.

    #### Docs

    AV support, published plugin state, and the bundle-size comparison are brought up
    to date.

## 1.0.0-rc.36

### Patch Changes

- c7ac7bd: Remove the `manifesto.js` dependency. IIIF Presentation 2 and 3 are now parsed first-party from the raw manifest JSON.

    **Canvases from viewer state, and painting annotations and their bodies, are now plain IIIF JSON rather than library objects.** They are typed `any`, so TypeScript will not flag the change: read them as JSON, or use the exported helpers — `getPaintingAnnotations`, `getCanvasId`, `getCanvasLabel`, `resolveCanvasImage`.

    Removed: `ManifestsState.getManifest`, `ManifestEntry.manifesto`, `ViewerState.manifest` (use `viewerState.manifestEntry?.json`), and `SearchProviderContext.manifest` (renamed `manifestJson`).

    Fixed on the way: v3 canvases render every annotation page instead of only the first; v2 `oa:Choice`, `viewingHint`, and sequence-level `viewingDirection` are read at all; v2 painting annotations resolve their `resource` bodies; a Collection no longer throws when handed to the manifest path.

    15.3 KB gzip smaller.

## 1.0.0-rc.35

### Patch Changes

- 85e2e81: **Breaking:** `gallery.fixedHeight` is now `gallery.size`, and it means the gallery's own extent rather than a thumbnail's height: the strip's height when the gallery is docked to the top or bottom, and the rail's width when it is docked to the left or right. The default is `100` — a 62px-tall thumbnail in a bottom strip, and an 84px-wide one in a side rail. `ViewerState.galleryFixedHeight` is now `ViewerState.galleryExtent`, and the settings control is relabelled "Gallery Size" with a 90–340 range.

## 1.0.0-rc.34

### Patch Changes

- ca1a765: Slim down the collapsed gallery and fix paged thumbnails in the side rail.

## 1.0.0-rc.33

### Major Changes

- 4afa631: **BREAKING:** remove the Svelte-only `PluginDef` plugin path. SDK plugins (`definePlugin`) are the one plugin path in 1.0.

    Removed from core's public API: the `PluginDef` type, the `definePlugin`, `createPanelPlugin`, and `createFlyoutPlugin` helpers, `ViewerState.registerPlugin`, the `ViewerState` constructor's third `initialPlugins` parameter, and the `icon` / `component` fields on `PluginMenuButton`, `PluginPanel`, and `PluginFlyout`. The `plugins` input on `<TriiiceratopsViewer>` and `<triiiceratops-viewer>` narrows from `Array<PluginDef | SdkPlugin>` to `readonly SdkPlugin[]`. There is no deprecation shim: a `PluginDef` passed to `plugins` is now ignored like any other non-SDK value.

    `PluginMenuButton`, `PluginPanel`, `PluginFlyout`, and `PluginUiTarget` all stay exported — they are the live chrome records both `registerSdkChrome` and the render sites use; only their `PluginDef`-path fields are gone. Nothing about SDK plugins changes: activation semantics, identity-keyed activation, chrome registration and ordering, compatibility negotiation, `PluginError` channels, and ADR 0010's fail-closed behavior are all untouched, and `unregisterPlugin`, the three chrome arrays, and the chrome reset still work exactly as they did.

    Why it is worth a breaking change: every one of those removed members was annotated `Component<any>` from `svelte`, and all of them are reachable from `ViewerState`. Because `ReadonlyViewerState` is `Readonly<Omit<ViewerState, …>>` and `Omit` still forces the full declaration to resolve, no amount of member omission removed the import — so a React or Vue consumer that installed every real dependency but not the optional `svelte` peer could not type-check the published declarations under `skipLibCheck: false`. `types/plugin.ts` now imports nothing from `svelte`, and `triiiceratops/selectors` and `triiiceratops/testing` type-check cleanly with no Svelte installed.

    The declaration guard is tightened to match. Its per-file exception for `types/plugin.d.ts` is gone, so a reintroduced `svelte` import there fails the build; and its allowance for compiled Svelte component declarations now identifies them by the `.svelte` source `svelte-package` copies alongside, rather than by the `.svelte.d.ts` extension — which a `*.svelte.ts` rune module's declaration shares. A planted `svelte` type import in `dist/state/viewer.d.ts`, reachable from the Svelte-free subpaths, now fails the build instead of slipping through.

    Migrating a `PluginDef`: define the plugin with the SDK's `definePlugin`, give it an `svgIcon` descriptor instead of a Svelte icon component, and mount your existing Svelte component from `view.mount(container, context)` with Svelte's own `mount`/`unmount`. Use `uiId` where you used `id` for `config.plugins` keying, `context.viewerState` where you used the `onInit(viewerState)` hook, and `context.surface.close()` where a flyout component received a `close` prop. See `docs/plugin-authoring.md`.

### Minor Changes

- 246dbda: add `createTestViewerHandle()` to `triiiceratops/testing`, so a React or Vue application can unit-test its own viewer-reading components without mounting a viewer.

    Getting a `viewer` to hand a `<Sidebar>` previously meant mounting the real custom element — OpenSeadragon, a manifest fetch, and a shadow root — which pushed a unit-level concern into Playwright. The new helper returns a `ViewerHandle` backed by a **real** `ViewerState`: real commands, real batched notifications, and a real selector runtime registered in the very `WeakMap` `useViewerSelector()` consults, so the framework helpers work against it unchanged rather than against a parallel test-only path. Nothing about the state is faked; only the harness is (CONTEXT.md **Test viewer context**).

    The returned handle is deliberately both shapes a framework helper accepts: it satisfies `ViewerHandleSlot`, so React passes it straight into `useViewer()` / `useViewerSelector()` where a `useViewerHandle()` slot would go, and it satisfies `ViewerHandle`, so Vue wraps it in a `shallowRef` where a template ref would go. `handle.element` is an inert, detached stand-in for the host — never connected, never upgraded, dispatching no viewer events — and it reports the handle's own state through `viewerState`, matching the invariant a mounted wrapper holds. `setOsdViewer()` injects a caller-supplied OpenSeadragon stand-in through the real readiness path, which is what makes `cadence: 'frame'` exercisable headlessly; no OSD fake ships here. `dispose()` is idempotent and removes the runtime's single underlying `ViewerState.subscribe`, so a test file creating many handles leaks nothing.

    Nothing is registered, rendered, fetched, or required: no custom element is defined, no React, Vue, or Svelte specifier appears anywhere in the built entry's module graph, and a DOM is not needed to import it. `build:testing` now ends in `check:testing-entry`, which walks the real `dist/testing/index.js` graph and fails the build on a React, Vue, or Svelte specifier — the source legitimately imports `svelte`, and the guard is about what actually ships.

- f7630d2: move the selector runtime into core as the one framework-neutral implementation shared by plugin activations and (next) the React/Vue framework wrappers. New entry point `triiiceratops/selectors` — which imports no Svelte runtime, though its declarations still reach the legacy plugin types' `svelte` `Component` import, so the optional `svelte` peer is still needed to type-check it — exports `createSelectorRuntime` plus `SelectorCadence`, `SelectorProjection`, `SelectorProjectionOptions`, `SelectorRuntime`, and `SelectorRuntimeOptions`; `@triiiceratops/plugin-sdk` now re-exports it, so plugin imports, `selectors.select(fn, equals)`, the React/Vue adapter signatures, and `pluginerror` command/subscription attribution are all unchanged.

    Two behavior changes come with it. Equality now gates the selector's **cached value**, not only its notification: a recompute whose result satisfies `equals` returns the previously returned reference, so `Selector.get()` is reference-stable while unchanged (previously it returned a fresh-but-equal value after any version bump). And a projection can choose a **cadence** (ADR 0011): `state` (the default batched inventoried-member watcher) or `frame`, which additionally wakes from the live OpenSeadragon instance's own `animation`/`viewport-change`/`animation-finish` events so continuous viewport values are readable reactively without being mirrored into viewer state. The frame ticker attaches lazily when an OSD instance appears and detaches on teardown or replacement — an idle viewer costs nothing and there is no `requestAnimationFrame` loop. Nothing about `ViewerState`, the state inventory, notification batching, or plugin subscription semantics changed.

- 971e748: add the custom element's state bridge and a property-only `searchProvider` input.

    `<triiiceratops-viewer>` now exposes the live per-instance `ViewerState` its viewer owns as a **getter-only** `viewerState` property on the element prototype (a Svelte instance export, so a host physically cannot replace it), paired with a new bubbling, composed `viewerstateavailable` event whose `detail` is that exact object. Availability means only that state can be bound — not that a manifest has loaded or OpenSeadragon is ready — and it is announced once per mounted state instance: ordinary state changes do not repeat it, while a disconnection that destroys the inner viewer and a later reconnection produce a new `ViewerState` and its own event. Because the property is populated before the event is dispatched, hosts bind race-free by listening then checking. `VIEWER_STATE_AVAILABLE_EVENT` and the `TriiiceratopsViewerElement` type are exported from `triiiceratops`.

    The element also gains `searchProvider`, forwarded to the viewer's existing native custom-search behavior. It is a **property-only** input: assign `element.searchProvider = (query, context) => …` before or after upgrade. Svelte derives an inert `searchprovider` observed attribute from every declared prop, so one appears in the custom-element API report annotated `attributeSupported: false`; any non-function value (such as a stray attribute string) is ignored with a debug-gated warning and never reaches the search path. Existing properties, callback properties, snapshots, events, and first-wins registration are unchanged.

- b975980: add the framework-neutral substrate the React and Vue wrappers are built on.

    Internal for now — nothing new is exported from a published subpath yet — but it is the whole shared half of both wrappers, so their behavior cannot drift apart. It comprises: a lazy, automatic, shared registration of `<triiiceratops-viewer>` that memoizes **both** outcomes, imports the self-contained element bundle by relative specifier, passes a `TriiiceratopsCoreConflictError` through unmodified, and diagnoses a tag already owned by a foreign constructor by probing `viewerState` on its prototype — synchronously, with no timeout, retry, or `customElements.whenDefined` used as a readiness signal, which is the only thing that turns `defineViewerElement`'s deliberately silent `false` into a prompt error instead of a hang. Shared prop metadata classifies every viewer input as attribute tier (`manifest-id`, `canvas-id`, `theme`, rendered declaratively on the server and the client's first render alike) or property tier (`manifestJson`, `themeConfig`, `config`, `initialCanvasRegion`, `plugins`, `searchProvider`), and one applier performs every property assignment: edge-triggered against the last applied prop value, compared with one uniform one-level `shallowEqual`, never awaiting registration, and never branching on a value's runtime type. A binding controller owns one element, its `ViewerState`, and exactly one selector runtime; it listens for `viewerstateavailable` before triggering registration and then reads the property, so already-ready and later-ready elements both bind exactly once, and each subsequent availability atomically disposes the previous runtime, publishes the new binding, and rebuilds the handle. `ViewerHandle` stays two members (`element`, `state`) because a `WeakMap` from `ViewerState` to its runtime resolves the rest internally. Development warns — once each, and only with debug logging on — about an unmemoized property-tier prop, a handle created but never passed to a viewer, and a second availability event with its silent viewer-state loss.

    Module evaluation touches no browser global, so a framework entry point built on this is safe to import during server rendering.

    `<triiiceratops-viewer>`'s `plugins` input is now declared explicitly in the element's `customElement.props` map. Behavior is unchanged — Svelte already emitted a prototype accessor and an inert observed attribute for it — but the defaults are now pinned (`type: 'String'`, no reflection) and the property appears in the custom-element API report annotated `attributeSupported: false`, recording that the property is the only supported channel. Its declared type is `readonly SdkPlugin[]` — the one plugin path in 1.0 (see the `PluginDef` removal in this release).

- 2f9538c: Finalize `triiiceratops/react` and `triiiceratops/vue` as supported, release-tested
  subpaths of core rather than experimental additions. They are subpaths — not
  separate `@triiiceratops/react` / `@triiiceratops/vue` packages — so the release
  still promotes the same six publishable tarballs, core first.

    Both subpaths resolve to precompiled JS and declarations with named exports only,
    and `react ^19` / `vue ^3.5` are OPTIONAL peer dependencies. Neither is a runtime
    dependency of core, and neither obliges the other: a React application installs no
    Vue, a Vue application installs no React, and neither installs Svelte.

    What now enforces that, so it cannot regress into a release:
    - **The no-Svelte type promise is checked PER ENTRY POINT.** `check:dts-svelte-types`
      already walked the whole published declaration graph, but its allowance for a
      compiled Svelte component's declaration is keyed by file — so it would have let
      `./react` re-export something reaching `TriiiceratopsViewer.svelte.d.ts`. Every
      export subpath except `.` is now additionally walked on its own, with no
      allowance at all: `./react`, `./vue`, `./selectors`, `./testing`, and
      `./image-export` must reach zero `svelte*` specifiers. `.` keeps the compiled
      component, because `.` is the Svelte-consumer entry its `svelte` export
      condition targets.
    - **The built wrapper graphs are checked too.** A new `check:framework-entries`
      walks what `exports["./react"].import` and `exports["./vue"].import` actually
      point at and fails on any `svelte*` specifier or on the other framework. It
      cannot pass vacuously: each entry must reach its own peer and must reach the
      self-contained element bundle it lazy-loads by relative specifier — which also
      pins the build order, since `svelte-package` clears `dist/` and the element
      bundle is written by a later step.
    - **The published tarball is checked against its own export map.** Core's packed
      archive must contain `dist/react.js`, `dist/react.d.ts`, `dist/vue.js`, and
      `dist/vue.d.ts`, every other `./dist/...` target its `exports` names must exist,
      `./react` and `./vue` must each declare both `types` and `import`, and
      `react` / `vue` / `svelte` must be declared, ranged, optional peers that appear
      nowhere in `dependencies`.
    - **The registry smoke installs the optional peer.** After the six published
      packages resolve, it now also resolves all four core subpaths from a consumer
      with no peer installed at all, then builds one throwaway consumer per framework
      — published core plus exactly one peer, at the range the published package
      itself declares — and imports that subpath for real in plain Node with no
      `window`, `document`, or `customElements`, asserting the named exports arrive,
      there is no default export, nothing registers a browser runtime, and the other
      framework and Svelte were never installed.

    The custom-element API snapshot's inert `searchprovider` and `plugins` observed
    attributes now carry an explanatory note beside `attributeSupported: false`.
    Svelte derives an observed attribute from every declared prop; these two inputs
    carry a function and an array of live plugin objects, so the property is the only
    supported channel and the attribute must not be wired up.

- cef4153: Add the React 19 framework wrapper at `triiiceratops/react`. A React application
  now renders `<TriiiceratopsViewer>` with typed props for every viewer input
  (including `searchProvider`), creates a handle with `useViewerHandle()`, reads
  live viewer state with `useViewer()` and `useViewerSelector()`, receives typed
  callbacks (`onStateChange`, `onCanvasChange`, `onManifestChange`,
  `onChoiceChange`, `onPluginError`, `onViewerError`) carrying the event detail
  directly, and gets a `ViewerHandle` through a forwarded ref — with no Svelte
  installed at runtime or at type-check time, no JSX build changes, and no manual
  custom-element setup. Registration of the self-contained element is automatic,
  lazy, and shared across every wrapper instance.

    The wrapper renders exactly one custom element and no layout wrapper. The
    attribute tier (`manifestId`, `canvasId`, `theme`) is rendered declaratively so
    a server render and the client's first render emit the same host; the property
    tier is applied imperatively and edge-triggered, so re-rendering with unchanged
    values never reloads a manifest, snaps the viewport, or restarts a plugin.
    `manifestId` and `canvasId` are uncontrolled inputs. `useViewerSelector` is
    built on `useSyncExternalStore` (hand-rolled — `use-sync-external-store` is not
    a dependency), supports inline projections and inline equality with no
    `useCallback` or `useMemo`, offers `state` and `frame` cadences, and surfaces a
    consumer's own projection failures through React error boundaries.
    `getServerSnapshot` is deliberately omitted, so a state-reading component
    rendered on the server fails loudly instead of hydrating from a fabricated
    snapshot.

    React 19 is an optional peer dependency.

- 15fd990: Add the Vue 3.5 framework wrapper at `triiiceratops/vue`. A Vue application now
  renders `<TriiiceratopsViewer>` with typed props for every viewer input
  (including `searchProvider`), puts an ordinary template ref on it to get the
  `ViewerHandle` shape (`viewer.value?.state`), reads live viewer state with
  `useViewer()` and `useViewerSelector()`, and receives typed emits
  (`state-change`, `canvas-change`, `manifest-change`, `choice-change`,
  `plugin-error`, `viewer-error`) carrying the event detail directly — with no
  Svelte installed at runtime or at type-check time, no `.vue` compilation of the
  wrapper, and no manual custom-element setup. Because the component is a render
  function, no `compilerOptions.isCustomElement` configuration is required.
  Registration of the self-contained element is automatic, lazy, and shared across
  every wrapper instance.

    The wrapper renders exactly one custom element and no layout wrapper.
    `inheritAttrs` is disabled and `attrs` are forwarded deliberately. The attribute
    tier (`manifestId`, `canvasId`, `theme`) is rendered declaratively as
    force-attribute vnode props, so a server render and the client's first render
    emit the same host; the property tier goes through the shared edge-triggered
    applier rather than vnode props, so object- and function-valued inputs are never
    stringified by `setAttribute` and re-rendering with unchanged values never
    reloads a manifest, snaps the viewport, or restarts a plugin. `manifestId` and
    `canvasId` are uncontrolled inputs and no `v-model` is offered.

    `provideViewer(handleRef)` and `<ViewerProvider :value="handleRef">` distribute
    the handle to deep trees. `useViewerSelector` is a `computed` that reads both the
    handle and the runtime's notification version in its own body: Vue reactive
    dependencies read by a projection are tracked with no manual watcher, a
    `<KeepAlive>` round trip rebinds every composable to the new `ViewerState`, and a
    failing projection or equality function throws during the consumer's own
    evaluation so it reaches `onErrorCaptured` and `app.config.errorHandler` instead
    of being swallowed, mislabelled, or served as a stale value. Both `state` and
    `frame` cadences are supported.

    Vue 3.5 is an optional peer dependency.

### Patch Changes

- 6510417: fix: make `config: { debug: true }` actually reach the framework wrappers, so their four development warnings can fire in the published package.

    `configureLogging` had exactly one product call site — `TriiiceratopsViewer` — and that component ships inside `dist/triiiceratops-element.js`, a fully self-contained bundle with no static imports that inlines its own copy of `logging/logger.js`. The React and Vue wrappers, the framework substrate and the selector runtime are a different module graph importing `dist/logging/logger.js`: a **second** logger instance whose debug gate nothing in the package ever wrote. So every warning those wrappers exist to raise — a handle created and never passed to a viewer, a property-tier prop rebuilt on every render, a second `ViewerState` after a `<KeepAlive>` round trip, and a `state`-cadence projection reading through `osdViewer` — was permanently silent for consumers, while every unit test passed, because under vitest the two "instances" are one module.

    The property-tier applier now bridges the flag: when it writes `config`, it resolves the value the way the element does (object or JSON string) and, if it carries a `debug` key, configures the wrapper-side logger. No new public API and no new switch — `ViewerConfig.debug` is still the only one. A `config` with no `debug` key states no opinion, so a second viewer configured for something unrelated never silences the first; debug mode remains one page-level flag where the most recently applied opinion wins.

    Two module-identity leaks behind the same symptom are closed with it. `dist/testing/index.js` inlined its own logger copy, which made `configureLogging` unreachable from that entry and let the minifier prove `debugEnabled` constant and **delete** the `osdViewer` probe outright — the warning was not merely silent there, it was absent from the artifact; `logging/logger.js` now stays external alongside `framework/runtimeRegistry.js`. And the selector runtime no longer decides the probe once at whatever moment a projection happened to be read first: debug mode is normally switched on _after_ that, so the probe is owed until it has run once with debug on. An idle viewer with debug off still installs no accessor, creates no timer, and re-evaluates nothing.

    Proven where it broke — in the artifact. The packed `framework-react` and `framework-vue` consumer fixtures each gained a route that installs the real tarball, provokes every warning with `config: { debug: false }` and asserts the console stays silent, flips the same viewer to `config: { debug: true }` and asserts each warning arrives, then flips it back and asserts silence again.

- 1fae8dd: key plugin activation lifetime to plugin identity instead of to the plugins array.

    The viewer's plugin lifecycle effect previously tore down and rebuilt _every_ plugin whenever the `plugins` array changed identity, so any host that re-evaluated its plugin list per render restarted all of them — losing plugin UI state, dropping subscriptions, releasing and re-installing styles, and re-registering toolbar chrome. It now diffs the incoming list against live activations by plugin **object reference**: a plugin present before and after is left completely untouched, one that is absent goes through the existing teardown path, and a newly present one goes through the existing activation path. Reordering a list whose membership is unchanged causes no activation churn at all.

    Nothing else about activation changes: compatibility negotiation, the `pluginerror` channels, chrome registration, ordering guarantees, and ADR 0010's fail-closed behavior are all as before, the `retry()` on a `PluginError` still performs its deliberate full re-activation of the single plugin instance it names, and unmounting the viewer still deactivates everything.

- 140c2c0: test(consumers): automate the promise that the framework subpaths need no Svelte at type-check time.

    SPEC's testing decisions require at least one type-test consumer that compiles with `skipLibCheck: false` and no Svelte installed, so a Svelte type leak fails the build. Nothing automated it: `strict-osd-types` sets `skipLibCheck: false` but installs `svelte` and imports the `.` entry, `docs-examples` installs `svelte` and skips lib checks, and the two framework fixtures were plain JavaScript with no `tsc` step at all. Every measurement of the promise had been a human running `tsc` by hand.

    `framework-react` and `framework-vue` — which already install exactly the right dependency set and no Svelte — now each carry a `tsconfig.json` (`skipLibCheck: false`, `strict`, `types: []`) and a `check` script the packed driver runs before the build. The programs use the subpaths' real exports rather than importing them bare: the component rendered with props from every tier (React's as JSX, in a `.tsx`), the hooks and composables called and their results consumed, each error class narrowed to, and every exported type annotating a value. Between them they cover `./react`, `./vue`, `./selectors`, and `./testing`; `.` stays exempt by decision and is asserted absent from the program, alongside the compiler options themselves, so retiring the guarantee fails the fixture rather than passing quietly.

    Mutation-tested against real installed artifacts: planting a re-export of the compiled Svelte component into `dist/react.d.ts` and `dist/vue.d.ts`, and a `svelte` type import into `dist/state/selectors/index.d.ts` and `dist/testing/index.d.ts`, each failed the fixture's `check`; all four reverted clean.

- 90a5701: The root `triiiceratops` entry is now framework-neutral: no entry except
  `triiiceratops/svelte` requires the optional `svelte` peer, at runtime or at
  type-check time.

    Svelte consumers import from `triiiceratops/svelte`:

    ```diff
    - import { TriiiceratopsViewer, ViewerState } from 'triiiceratops';
    + import { TriiiceratopsViewer, ViewerState } from 'triiiceratops/svelte';
    ```

    Moved: `TriiiceratopsViewer`, the constructible `ViewerState` class,
    `VIEWER_STATE_KEY`, `ManifestsState`, `manifestsState`. `triiiceratops/svelte`
    re-exports the root entry, so that one specifier change is sufficient.
    `ViewerState` is still a root export as a **type**. React, Vue, and
    custom-element consumers are unaffected.

- 2c9dcdb: keep Svelte out of the published type surface: `ViewerState`'s four reactive-collection members (`visibleAnnotationIds`, `userAnnotations`, `loadedManifestIds`, `selectedChoices`) are now declared as plain `Set`/`Map` while still holding `SvelteSet`/`SvelteMap` at runtime, so `triiiceratops` declarations resolve with no `svelte` package installed. Reactivity and notifications are unchanged; the invariant that these members hold reactive collections now lives in the state inventory (`REACTIVE_COLLECTION_MEMBERS`), and `build:lib` fails if a Svelte type import reappears in the published declaration graph.
- 140c2c0: fix(vue): one template ref put on two `<TriiiceratopsViewer>`s now throws `TriiiceratopsHandleConflictError` naming both elements, instead of silently binding twice.

    A handle identifies exactly one viewer. `triiiceratops/react` has enforced that since it shipped — the `useViewerHandle()` slot is handed to the binding, which claims it and throws when a second element claims the same slot. `triiiceratops/vue` could not: its handle is an ordinary template ref, which the wrapper never sees as a prop, so a ref reused on a second viewer just got overwritten and every composable reading through it silently followed whichever viewer mounted last.

    The Vue wrapper now resolves the ref Vue itself recorded for the component to the BOX the value will be written into, and gives that box the substrate's own handle slot to claim — so the ownership rule, the detection, and the error message are shared with React and cannot drift. Vue's public handle type is unchanged; nothing new is exported.

    Two shapes are deliberately exempt, because sharing is the intent rather than a mistake: a ref inside `v-for` (Vue collects every match into an array) and a callback ref. `<KeepAlive>` is handled explicitly — a deactivated viewer gives the ref back, since Vue has already cleared it, and takes ownership again on reactivation.

    Proven on the artifact: both packed framework fixtures gained a `double-bind.html` route that installs the real tarball, puts one handle on two viewers, and asserts the same error, with the same code and both element descriptions, reaches the framework's own error handling within milliseconds.

## 1.0.0-rc.32

### Patch Changes

- 2b59e2e: tweak the gallery extend button and use same thumbnail size for both collapsed and extended views

## 1.0.0-rc.31

### Patch Changes

- 2f811cc: honor the start canvas in IIIF Presentation 2.x manifests (`sequences[].startCanvas`), not just the v3 `start` property

## 1.0.0-rc.30

### Patch Changes

- 7ff8c4b: improve performance of annotation overlays and tooltip positioning

## 1.0.0-rc.29

### Patch Changes

- 4eca8dc: Fix theme tokens not reaching the canvas in the Svelte (light-DOM) build. `OSDViewer`'s wrapper used the same `viewer-root` class as the real viewer root, and the published `triiiceratops/style.css` re-declares every base `--tri-*` / `--ui-*` token on that class — so the nested copy shadowed the root's `theme` prop and `themeConfig`, painting the canvas surface with the stock light `--tri-viewer-bg` (white) in every theme. The wrapper is now `osd-root`, so only the actual viewer root carries `viewer-root`.

    The bug only affected the packaged Svelte distribution; the custom-element (shadow DOM) build, dev, and source were never affected. `osd-root`/`viewer-root` are internal markup details, not documented styling hooks, but the class change is observable in the DOM — if you were selecting the inner `.viewer-root` element, target `.osd-root` instead.

- b6bc43f: Fix SDK plugin chrome being labelled with the raw package name. A plugin's toolbar tooltip/aria-label and its docked-panel header rendered `@triiiceratops/plugin-pdf-export` instead of "PDF Export": core passed `SdkPluginMeta.name` — the package-qualified identity — straight through as display copy, and then resolved it against CORE's message catalog, where a plugin's own title key never lives.

    `definePlugin` gains an optional `title`. Core resolves it through the plugin's OWN `catalog` in the viewer's active locale (English fallback), so plugin titles stay translated and follow a `config.locale` change; a `title` with no matching catalog key renders verbatim, so a monolingual plugin can just write `title: 'My Plugin'`. All four first-party plugins now declare their existing catalog title keys, restoring their localized names (`PDF Export` / `PDF-Export`, `Download Image` / `Bild herunterladen`, `Image Adjustments` / `Bildanpassungen`, `Annotation Editor` / `Anmerkungs-Editor`). The image-manipulation flyout's toggle and dialog `aria-label` now also agree with the label announced inside it.

    Backwards compatible: a plugin with no `title` renders exactly what it rendered before — its `name` looked up in core's catalog, else `name` verbatim — and the legacy `PluginDef` path, where `name` IS documented display copy, is unchanged. Do not work around this by overriding `name`: it keys the plugin registry, namespaces the plugin's injected styles, and sets `data-plugin-name`.

## 1.0.0-rc.28

### Minor Changes

- 809d6a6: Add an expandable thumbnail gallery — a full-column grid of every canvas, in the spirit of Mirador's gallery view. A small caret centered on the gallery's canvas-facing edge expands the docked strip/rail to fill the viewer's center column (a floating gallery gets a maximize button instead), animating open as a drawer sliding out of its dock edge — a bottom-docked strip grows upward. The caret keeps its edge across the transition, so it never jumps out from under the cursor; only its glyph flips to point the way the gallery will travel next. Side panels and the docked toolbar rail stay visible and usable, and OpenSeadragon keeps its size underneath, so collapsing never re-fits the image. Clicking a thumbnail selects that canvas and collapses back to it; `Escape` collapses without closing the gallery.

    The expanded view is the floating window's grid at viewer size — the same `gallery.fixedHeight` cell floor, padding, and gap — rather than a third layout with its own density, so the two cannot drift apart.

    New state on `ViewerState`: `galleryExpanded` (command state, via `setGalleryExpanded()` / `toggleGalleryExpanded()`, and reported in `ViewerStateSnapshot`); expanding implies opening the gallery, and closing the gallery clears it. Expanding leaves `dockSide` untouched, so collapsing restores the strip, rail, or floating window exactly where it was. New config: `gallery.expanded` to boot straight into the grid.

- 63fe1bb: Fix a plugin SDK regression: an SDK plugin could not tell whether its own panel or flyout was open. A legacy `PluginDef` learned this from its Svelte component's mount/destroy lifecycle, but core mounts an SDK plugin once and re-parents its content element in and out of the open surface (so Activation state survives close→reopen), and nothing replaced the lost signal. Three things blocked it: `ViewerState` had no public reader for plugin open state, the `pluginUiState` member was classified `internal` in the state inventory and therefore excluded from the framework-neutral subscription watcher, and `togglePluginOpen` — the toolbar-button path, i.e. how users actually open and close a plugin — notified nobody.

    New `PluginContext.surface` (`PluginSurface`) is the plugin's own chrome: `isOpen` and `target` are live getters over viewer state, so they compose with `context.selectors` like any other viewer state, and `open()`/`close()`/`toggle()` drive the same commands the toolbar does. It closes over the plugin's chrome id (also exposed as `surface.id`, the `config.plugins` key), so a plugin never re-derives it. `surface.close()` also restores the self-close affordance the legacy `close` prop provided. Open-state changes now notify from every write source alike: the toolbar button, flyout light-dismiss, `config.plugins[uiId].open`, and `ViewerState.setPluginOpen`.

    Supporting public API: `ViewerState.isPluginOpen(id)` (the read half of `setPluginOpen`), `ViewerState.togglePluginOpen(id)`, `ViewerState.ensurePluginUiState(id, target?, position?)` (host-facing chrome seeding), and `createPluginSurface`, exported from both `triiiceratops` and `triiiceratops/testing`. `setPluginOpen` now no-ops without notifying when the plugin is already in the requested state, matching `setPluginTarget`/`setPluginPosition`.

    The SDK test kit's `createTestViewerContext` exposes the REAL surface over the real state (new `uiId`, `target`, and `open` options; `surface.isOpen` defaults to `true` so a surface-gated plugin is exercised in its active state). A chrome-less host — a bare `runActivation` into a container the caller placed — gets an always-open stub with no-op movers, since nothing could be hiding the plugin's UI.

## 1.0.0-rc.27

### Patch Changes

- dfd84ab: Bundle the framework-neutral `triiiceratops/image-export` entry so Node ESM consumers can load it without extensionless relative imports, and inline the annotation editor's Annotorious stylesheet instead of emitting a Vite-only `?inline` package import.

## 1.0.0-rc.26

### Minor Changes

- 064bf1f: Add a core-owned-chrome activation path for SDK plugins, then complete the migration onto it as the only path. Core now renders a plugin's toolbar button from `meta.icon`/`target`, places the anchored flyout / docked panel container, and hands `view.mount` a content-only element; core owns open/close, anchoring, and dismiss (`SdkPluginMeta.dismiss`: `'light' | 'explicit'`, default `'light'`). A failed activation degrades silently (ADR 0010): logged, emitted on `pluginerror`, no toolbar button. The legacy SDK self-render path (the `tri-sdk-plugin-host` bare host) and the transitional `__coreChrome` routing marker are removed — every SDK plugin is chrome-managed unconditionally, one rendering path. Also fixes a latent a11y defect: the toolbar group separator is now an `<li role="separator">` rather than a bare `<div>` inside the actions `<ul>`.

    Let a consuming app decide where a plugin's docked panel opens, at runtime, for any plugin (SDK or legacy `PluginDef`): `config.plugins[id].position` (`'left' | 'right' | 'bottom' | 'overlay'`) reactively overrides the panel's dock side, mirroring the existing `target` override. New `ViewerState.getPluginPosition`/`setPluginPosition` mirror `getPluginTarget`/`setPluginTarget`. `PluginPanel.position` (the old static field baked on at registration) is removed — the effective position now lives only in reactive per-plugin UI state.

    Extend the `triiiceratops/image-export` seam with canvas ↔ image coordinate-space helpers (`canvasPointToImagePoint`, `imagePointToCanvasPoint`, `transformAnnotationToCanvasSpace`, `transformAnnotationToImageSpace`, `CanvasImageSpaceDimensions`) plus `resolveCanvasImage`/`getCanvasId`, so plugins can consume shared coordinate-space logic instead of carrying copies of core modules.

    Make the published TypeScript declarations resolve `OpenSeadragon` types for consumers without a manual `@types/openseadragon` install: `@types/openseadragon` is now a runtime dependency, and the public declarations naming OSD types (`viewerState.osdViewer`, `ViewerConfig.openSeadragonConfig`) reference the `openseadragon` module rather than an ambient global, so a strict-TypeScript consumer compiles under `skipLibCheck: false`. Also adds checked-in, machine-reviewable API snapshots (per-package declaration reports and `exports` maps, the custom-element property/event surface, the browser runtime shape and capabilities, the plugin API version and capability vocabulary, the public CSS token list, and the state inventory) and enables strict TypeScript with no `any` in public declarations across every package.

## 1.0.0-rc.25

### Minor Changes

- 35b071a: Annotation editor overhaul: the plugin now owns display sync (storage adapters are pure `load`/`hydrate`/`create`/`update`/`delete`), surfaces adapter failures via `onPersistenceError` with rollback and retry, adds a custom body editor API (Svelte or DOM `render` hook), adds persistence-aware undo/redo, adds UI configuration knobs and flyout rendering, and treats points as first-class IIIF `PointSelector` annotations with a shared `pointStyle` config for consistent read-only/edit rendering. The public types are generic over the annotation body (`AnnotationEditorConfig<TBody, THostContext>`, generic `W3CAnnotation`) and the `AnnotationStorageAdapter` contract is fully typed. Also fixes a data-loss bug (body save on a fresh annotation could trigger a spurious delete), a stale-cache race in `AnnotationStore.resolve()`, and de-duplicates the vendored Annotorious stylesheet in favor of a single imported source. Ships a vitest adapter conformance suite (`triiiceratops/plugins/annotation-editor/testing`) and expanded docs, including v1 adapter migration notes.

### Patch Changes

- 518c3e0: fix summary/description parsing for v2 manifests

## 1.0.0-rc.24

### Patch Changes

- Deprecated the annotation editor's global `triiiceratops:annotation-editor:request-edit` and `triiiceratops:annotation-editor:active-edit-id` window-event wiring. Events are still dispatched for one release, but in-viewer edit coordination now uses a per-viewer channel.

- b80c118: Fix race condition when passing both canvas id and manifest id as props; was resulting in defaulting to first canvas

## 1.0.0-rc.23

### Patch Changes

- 084a204: enable controlling visibility of the canvas info button

## 1.0.0-rc.22

### Patch Changes

- 0382794: add utility for automatically adjusting primary color for text to ensure sufficient contrast

## 1.0.0-rc.21

### Patch Changes

- 3e89ac7: Fix image adjustment plugin's slider styling

## 1.0.0-rc.20

### Patch Changes

- ec0f40c: remove collection count badge

## 1.0.0-rc.19

### Minor Changes

- 4595c5a: Add an `image-download` plugin for downloading the current canvas (or current multi-canvas view) as a raster image, with modes for composite canvases, a single image, and the current OSD view, plus IIIF `level0`-aware resolution options. Also fix `pdf-export` silently dropping every image after the first on a composite canvas (a canvas painted with more than one image) — it now composites all of them onto the PDF page.

    `pdf-export`'s toolbar/panel icon changed from `DownloadSimple` to `FilePdf` so it's visually distinct from the new `image-download` plugin's icon; the `DownloadSimple` named export from `triiiceratops/plugins/pdf-export` is replaced by `FilePdf`.

### Patch Changes

- ce3114d: Add image download plugin and custom select component

## 1.0.0-rc.18

### Minor Changes

- ee6d025: Remove Tailwind CSS and DaisyUI as dependencies. Styling is now plain vanilla CSS with CSS-variable theme tokens, so consumers no longer need any Tailwind/DaisyUI setup.

    **Breaking:** the `DaisyUITheme` type and `DAISYUI_THEMES` constant have been removed. Use `BuiltInTheme` and `BUILTIN_THEMES` instead — they expose the same values (`'light' | 'dark' | 'Teal' | 'dracula'`).

## 1.0.0-rc.17

### Patch Changes

- 4e76a88: make canvas info panel appear above gallery if they intersect, also center canvas panel over button

## 1.0.0-rc.16

### Patch Changes

- 7fdad1d: FINALLY removed the focus outline from OSD

## 1.0.0-rc.15

### Patch Changes

- b17c64c: Position all 4 toolbar positions fully in the corner of the viewer rather than having a small space. It looks less like a "tab" now but better when there are no border radii

## 1.0.0-rc.14

### Patch Changes

- 2152e37: remove `.select-none` from the search result container to allow text selection

## 1.0.0-rc.13

### Patch Changes

- 11093eb: Clean up five outstanding bugs: 1. Show collection label (#47); 2. Fix loading first manifest in a collection with wrong viewing direction (#46); 3. Only show canvas metadata button when there is additional info and also make it stand out a little more (#45); 4. Normalized image sizes for paged and continuous behaviors (#44); 5. Fix line from annotation label to annoation on canvas so it always attaches to the "inside" side of the label (#43).

## 1.0.0-rc.12

### Patch Changes

- 10ec26d: support multiple targets in v2 search responses

## 1.0.0-rc.11

### Patch Changes

- 97b1873: Don't use hover tooltip for search annotations

## 1.0.0-rc.10

### Patch Changes

- 8d1d9f5: Add IIFE plugins to build and publish workflow; they were missing from NPM

## 1.0.0-rc.9

### Patch Changes

- 0011af1: Expose start and end canvas selections from pdf export plugin to consuming app

## 1.0.0-rc.8

### Patch Changes

- 0c7b897: Add a getFilename callback optional prop for the PDF Export plugin

## 1.0.0-rc.7

### Patch Changes

- b9797c4: restore close buttons on panels and on config

## 1.0.0-rc.6

### Patch Changes

- 89e6da5: Update the tool panels to stack vertically instead of horizontally. Update PDF Export plugin to take a custom filename. This also includes a significant internal refactor that did not touch the public API.

## 1.0.0-rc.5

### Patch Changes

- cc7606c: Handle translations in v2 manifests

## 1.0.0-rc.4

### Patch Changes

- 6931472: Fully support provider with nested `seeAlso` and rename `MetadataDialog` to `MetadataPanel` internally

## 1.0.0-rc.3

### Patch Changes

- 5bbc06f: fix annotations and demo url state

## 1.0.0-rc.2

### Patch Changes

- 7574929: santize and style html from iiif resources, render all items of a label array, fix start canvas, better handling of canvas and image differing

## 1.0.0-rc.1

### Patch Changes

- f70ebe0: fallback to first canvas thumbnail if manifest level thumbnail not present and use for collections pane

## 1.0.0-rc.0

### Major Changes

- First 1.0 release candidate. Lots of small to medium changes made to support more of the IIIF spec. Triiiceratops is now roughly at parity with other popular viewers for images. We still don't support audio or video (or 3D) yet.

## 0.20.3

### Patch Changes

- 674d5c6: more accurate OCR text on PDF positioning

## 0.20.2

### Patch Changes

- 287db30: extend pdf export plugin

## 0.20.1

### Patch Changes

- c67ca74: Add hook for consuming application to add OCR text to canvases during PDF Export plugin export

## 0.20.0

### Minor Changes

- 2953dca: Change plugin configuration so that their visibility and state can be controlled through the config like core toolbar tools

## 0.19.5

### Patch Changes

- 1b20277: fix pdf export cover page data parsing

## 0.19.4

### Patch Changes

- c217cf6: add logging to pdf export

## 0.19.3

### Patch Changes

- f7b86b6: fix: improve canvas index handling in PDF export panel

## 0.19.2

### Patch Changes

- 0b103ab: harden pdf export plugin coversheet data shape

## 0.19.1

### Patch Changes

- 5c0a47f: Use inline styles for gallery thumbnails because Tailwind v4 is using @property which isn't working for the web component (presumeably because of shadow dom weirdness)

## 0.19.0

### Minor Changes

- 8f8f5d0: Add PDF Export plugin and a few small updates to core to support it

## 0.18.0

### Minor Changes

- 118dc37: Fix canvas choice objects for second canvas when in viewing mode; fix packaging for svelte component library to ensure it never incluces its own runtime

## 0.17.0

### Minor Changes

- 23e09d6: Enable adding a custom searchService callback prop and manifest json directly

## 0.16.11

### Patch Changes

- bdfccc2: fix falsely reported peer dependencies

## 0.16.10

### Patch Changes

- 3c4235d: refactor special level 0 source handling

## 0.16.9

### Patch Changes

- fbf59ca: more mobile regressions; cover with tests this time

## 0.16.8

### Patch Changes

- 315f7fb: complete mobile regression fix

## 0.16.7

### Patch Changes

- aaf6c5f: fix mobile rendering regression

## 0.16.6

### Patch Changes

- 182e5cf: change strategy for removing image on canvas change

## 0.16.5

### Patch Changes

- 05c2252: wip: level 0

## 0.16.4

### Patch Changes

- 4127fa3: check for 401 in background instead of blocking and continue working on continuous viewing stability

## 0.16.3

### Patch Changes

- 75e513a: fix level 0 regression

## 0.16.2

### Patch Changes

- 27d59a4: speed up and fix bugs in continuous mode

## 0.16.1

### Patch Changes

- 446096c: friendly 401 error message for info.json

## 0.16.0

### Minor Changes

- 0ee1fc4: Pass through OSD config; zoom to active canvas by default when viewing mode is continuous

## 0.15.6

### Patch Changes

- 4df4515: increase gallery height when docked top or bottom so active thumbnail ring is visible

## 0.15.5

### Patch Changes

- 05e136a: Display both canvas labels in paged viewing mode

## 0.15.4

### Patch Changes

- b4af2ea: disable default canvas selection if canvas_id is provided as prop

## 0.15.3

### Patch Changes

- 25edc3d: second attempt at fixing active canvas when behavior is paged

## 0.15.2

### Patch Changes

- 339a03b: Fix setting active canvas in 'paged' mode

## 0.15.1

### Patch Changes

- 3fa188f: fix active canvas on load

## 0.15.0

### Minor Changes

- 2eb3cfd: Display total results number; concatenate all exerpts per page with separator; add two-way sync between active search result and active canvas; rename toolbar position "top" to "top-right" and add new "top-left" position.

## 0.14.1

### Patch Changes

- 01f4b47: enable config to override manifest behavior setting

## 0.14.0

### Minor Changes

- d6408a8: Implement IIIF choice spec

## 0.13.0

### Minor Changes

- a65b845: Fully implment behavior (paged, individual, continuous) and viewing direction

## 0.12.8

### Patch Changes

- ed29800: Convert annotations component from a floating panel to a docked side panel (either side optional)

## 0.12.7

### Patch Changes

- 9a2546e: Improve toolbar button padding/spacing

## 0.12.6

### Patch Changes

- f2035ba: add pagedViewOffset to the config, demo, and docs

## 0.12.5

### Patch Changes

- 1fc99e2: fix canvas canvas discovery of iiif 2.0 pres api

## 0.12.4

### Patch Changes

- 5def8ef: Changed `viewingMode` from a getter to a dedicated `$state` property with its own getter/setter to try and fix an issue where 'paged' viewing mode wasn't working in one consuming application

## 0.12.3

### Patch Changes

- 9c95d95: Trying a different dynamic tooltip theming approach

## 0.12.2

### Patch Changes

- be75cc2: Pass themeConfig colors to the toolbar tooltips

## 0.12.1

### Patch Changes

- 60cca4f: Add manifest URL to metadata dialog

## 0.12.0

### Minor Changes

- 8dd3b38: New feature: viewing mode and customizeable thumbnail sizes

## 0.11.2

### Patch Changes

- d71cd9f: Add lint and format configs, resolve lint errors, run formatting, and make plugins SSR safe

## 0.11.1

### Patch Changes

- 1169712: make toolbar open button match canvas nav

## 0.11.0

### Minor Changes

- 39dcd99: Breaking change: combined the left and right menues into a single 'Toolbar'. The config has been renamed as well. There are now three positions for the single toolbar, left, right, and top. This release also includes zoom controls and double-click to zoom.

## 0.10.5

### Patch Changes

- a461715: fix bug preventing full screen toggling from web component

## 0.10.4

### Patch Changes

- fc9fc4a: show search spinner until search returns and visually indicate the clicked search result

## 0.10.3

### Patch Changes

- 8ebf1a0: enable search pane to be docked on left or right and configured

## 0.10.2

### Patch Changes

- 9f9e9f4: group search results by canvas, render the mark tag, scroll active thumbnail into view

## 0.10.1

### Patch Changes

- edbd565: syle scrollbars in gallery and search pane to be narrow; try to resolve race condition when initiating with a search query

## 0.10.0

### Minor Changes

- 8d71184: Major refactor of the plugin system AND added an initial annotation editor plugin

## 0.9.13

### Patch Changes

- c5cb50b: Enable transparent background config

## 0.9.12

### Patch Changes

- 8604959: Search panel width is not configurable

## 0.9.11

### Patch Changes

- 17eb020: exclude daisyui reset

## 0.9.10

### Patch Changes

- 4647d5d: scope daisyui to viewer root element

## 0.9.9

### Patch Changes

- 9ee87f0: paraglide hell

## 0.9.8

### Patch Changes

- 8c8aa10: more paraglide i18n fixes

## 0.9.7

### Patch Changes

- 997bf55: upgrade and use paraglide v2 API

## 0.9.6

### Patch Changes

- 3aa1826: maybe NOW the paraglide messages make it to npm...

## 0.9.5

### Patch Changes

- 923333c: build: Copy paraglide output to `dist` in `build:lib` script.

## 0.9.4

### Patch Changes

- 0dc41a7: compile i18n messages before builds

## 0.9.3

### Patch Changes

- 5ccb554: Move phospher-svelte to runtime deps

## 0.9.2

### Patch Changes

- 2a76f99: Change how styles are bundled

## 0.9.1

### Patch Changes

- ceba065: Remove css import from index.ts

## 0.9.0

### Minor Changes

- 8f2cf38: distribute as svelte component library package (not vite)

## 0.8.2

### Patch Changes

- 3192bf7: fix types in svelte component library build output and refactor OSD to import onMount

## 0.8.1

### Patch Changes

- 47f8517: internalize phospher-svelte

## 0.8.0

### Minor Changes

- 644f253: Make SSR safe for use in SvelteKit applications; expose iiif search query for external setting

## 0.7.2

### Patch Changes

- b8bb035: Fix right menu transition

## 0.7.1

### Patch Changes

- af4c4fc: When only one floating menu item is enabled, display it instead of the menu

## 0.7.0

### Minor Changes

- 3cac23b: Add both a config prop for initial state and two-way state binding (events for web component and bindable state for svelte environments)

## 0.6.0

### Minor Changes

- 407c2d3: Add a comprehensive theming system that supports selecting an existing theme, overriding some or all of a theme by passing values as a prop, or providing the Tailwind CSS and DaisyUI CSS file.

## 0.5.0

### Minor Changes

- 82e87a9: Expose the selected canvas state as a prop that can be changed by external actors

## 0.4.0

### Minor Changes

- e91c5ba: Add an initial plugin slot framework and add image filter tools as the first plugin to use it.

## 0.3.4

### Patch Changes

- 6c5a9bd: Metadata modal can overflow viewer container. Language change applies immediately to the annotation badge overaly.

## 0.3.3

### Patch Changes

- 61d4461: Update CI/CD to publish in a single PR rather than opening a second for the version bump.
- 2d79871: Fix thumbnail fetching for level 0 resources

## 0.3.0

### Minor Changes

- 1716ff0: Implement i18n (paraglide) and setup changeset and CI/CD
