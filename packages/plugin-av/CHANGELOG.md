# @triiiceratops/plugin-av

## 1.2.0

### Minor Changes

- 8aac725: The script-tag build no longer has to load after core's script: it reads core's utilities when first used, so either order works.
- 1979f2f: Drop Svelte: the panel is plain DOM, the plugin no longer requires the retired `shared-svelte-runtime` capability, and the optional `svelte` peer is gone.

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

## 1.1.3

### Patch Changes

- 26a0f96: Write and restore the reader's Choice picks in content states as a `ChoiceState` on a `SpecificResource` target. The AV plugin's codec fallback is no longer recorded as a pick.
- Updated dependencies [26a0f96]
    - triiiceratops@1.5.0
    - @triiiceratops/plugin-sdk@1.0.3

## 1.1.2

### Patch Changes

- b6306e7: `AVState.currentTime` reports the time a navigation asked for until the media can seek there, so a captured content state keeps its `#t=` while media loads.
- Updated dependencies [891d922]
- Updated dependencies [1fd7942]
- Updated dependencies [1fd7942]
- Updated dependencies [1fd7942]
    - triiiceratops@1.4.0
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

## 1.0.5

### Patch Changes

- 25d722e: Initial IIIF Presentation 4 support.
- Updated dependencies [25d722e]
    - triiiceratops@1.1.0
    - @triiiceratops/plugin-sdk@1.0.0

## 1.0.4

### Patch Changes

- 0be4a02: Add audio/video annotation indicators to the transport, stabilize canvas info
  popover positioning, and disable annotation connectors on mobile.
- Updated dependencies [0be4a02]
    - triiiceratops@1.0.3
    - @triiiceratops/plugin-sdk@1.0.0

## 1.0.3

### Patch Changes

- f10b978: place all panels on bottom on mobile widths
- Updated dependencies [f10b978]
    - triiiceratops@1.0.2
    - @triiiceratops/plugin-sdk@1.0.0

## 1.0.2

### Patch Changes

- 8680fee: Thumbnail navigation and `no-nav` ranges in the structures panel (cookbook
  0229), toolbar menu button placement on touch devices, tooltip visibility at
  the far left edge, and a single shared media time parser/formatter
  (`formatMediaTime`) in place of the duplicated implementations.
- Updated dependencies [8680fee]
    - triiiceratops@1.0.1
    - @triiiceratops/plugin-sdk@1.0.0

## 1.0.1

### Patch Changes

- 1df3a76: `svelte` is an optional peer dependency, as it already is on core and the SDK.
    - triiiceratops@1.0.0

## 1.0.0

### Major Changes

- 34742cb: `@triiiceratops/plugin-av` 1.0 — the first-party audiovisual claimant.

    The plugin claims audiovisual canvases through core's `claimCanvas` seam, renders
    their media, and publishes commandable `AVState` (`getPluginState('av')` /
    `getAVState`). Playback controls reach the viewer's control bar through core's
    media-agnostic `transport-chrome` seam.

    **Captions.** `AVState` publishes the current canvas's captions —
    `captionTracks`, `activeCaptionTrack` and `setCaptionTrack` — so a host can
    switch a track on rather than waiting for a reader to find the control. Only
    tracks the canvas can actually paint are offered: a sound recording attaches its
    tracks for the transcript to read, and a canvas whose picture is a companion
    hides the element behind it. A track is offered only once its file has parsed
    with cues in it, so the offered set grows asynchronously and `subscribe` is what
    says when.

    Captions are held clear of the control bar. The bar floats over the foot of the
    picture, which is exactly where an auto-placed WebVTT cue lands, so a reader with
    the controls up could not read them. The plugin lifts the showing track's cues by
    what the bar covers, through WebVTT's own `line`/`lineAlign` placement — the cue
    box is painted in the user agent's shadow DOM, where no stylesheet or measurement
    of ours reaches — and puts them back down when the bar goes. A cue the WebVTT
    file placed itself is left alone, and the lift is capped so a shallow canvas does
    not lose its captions off the top instead.

    **Notes.** The plugin lists a claimed canvas's timed manifest annotations beside
    the transcript, as a Notes section: each note's time span and text in time order,
    the notes covering the playhead marked as the recording moves, and a click
    seeking to a note's start without starting playback. A note is listed only when
    its target parses to a temporal media fragment and its body is a `TextualBody`
    with no `format` or `text/plain`; HTML, external and image bodies and
    whole-canvas comments are skipped rather than guessed at. The rows share the
    transcript's lazy chunk, marking, formatting and keyboard handling.
    Media-fragment times are read through core's own `parseIiifTime`.

    **Fixed:** a caption track filled less than its canvas. The plugin's own rule for
    the media element's height lost to core's published preflight reset
    (`.viewer-root video { height: auto }`), which collapsed a video to the user
    agent's default 150px and left the stage's black ground showing under the
    picture.

### Patch Changes

- Updated dependencies [34742cb]
- Updated dependencies [34742cb]
    - @triiiceratops/plugin-sdk@1.0.0
    - triiiceratops@1.0.0
