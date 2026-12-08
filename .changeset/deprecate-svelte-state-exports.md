---
'triiiceratops': minor
---

Deprecate the runtime `ViewerState`, `ManifestsState`, `manifestsState` and `VIEWER_STATE_KEY` exports of `triiiceratops/svelte`: they are separate from the viewer's own state, so reach it through `bind:viewerState` and pass a manifest you already have as `manifestJson`.
