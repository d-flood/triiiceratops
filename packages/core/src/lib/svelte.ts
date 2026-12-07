/**
 * `triiiceratops/svelte` — the Svelte 5 entry point. A superset of the
 * framework-neutral `.` entry, plus the component and constructible state that
 * need Svelte installed. Without Svelte, use `triiiceratops/testing`.
 */

export * from './index.js';

export { default as TriiiceratopsViewer } from './components/TriiiceratopsViewer.svelte';

// The constructible signal-backed state classes. `.` exports `ViewerState` as a
// type; this shadows that with the runtime class (an explicit re-export takes
// precedence over the `export *` above).
export { ViewerState, VIEWER_STATE_KEY } from './state/viewer.js';
export { ManifestsState, manifestsState } from './state/manifests.js';
