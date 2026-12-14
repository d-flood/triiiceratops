---
'triiiceratops': minor
---

Deprecate the runtime `ViewerState`, `ManifestsState`, `manifestsState` and `VIEWER_STATE_KEY` exports of `triiiceratops/svelte` and keep support for preregistered manifests. Read `bind:viewerState` in an effect once defined and prefer `manifestJson` for inline data.
