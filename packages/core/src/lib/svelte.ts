/**
 * `triiiceratops/svelte` — the Svelte 5 entry point. A superset of the
 * framework-neutral `.` entry, plus the component. Without Svelte, use
 * `triiiceratops/testing`.
 */

import { bridgeReactivity } from './components/reactivityBridge.js';
import { setReadHook } from './reactive.js';
import {
    ManifestsState as ManifestsStateClass,
    manifestsState as manifestsStateInstance,
} from './state/manifests.js';
import {
    VIEWER_STATE_KEY as VIEWER_STATE_KEY_VALUE,
    ViewerState as ViewerStateClass,
} from './state/viewer.js';

export * from './index.js';

export { default as TriiiceratopsViewer } from './components/TriiiceratopsViewer.svelte';

// State built from the values below updates Svelte markup, viewer or not.
bridgeReactivity(setReadHook);

/**
 * @deprecated A copy separate from the viewer's own state; reach a viewer's
 * state through `bind:viewerState`. Removed in the next major version.
 */
export const ViewerState: typeof ViewerStateClass = ViewerStateClass;
export type ViewerState = ViewerStateClass;

/** @deprecated The viewer sets no Svelte context. Removed in the next major version. */
export const VIEWER_STATE_KEY: typeof VIEWER_STATE_KEY_VALUE =
    VIEWER_STATE_KEY_VALUE;

/** @deprecated See {@link manifestsState}. Removed in the next major version. */
export const ManifestsState: typeof ManifestsStateClass = ManifestsStateClass;
export type ManifestsState = ManifestsStateClass;

/**
 * @deprecated A cache separate from the viewer's own: pass a manifest you
 * already have as `manifestJson`, and read what the viewer loaded through
 * `bind:viewerState`. Removed in the next major version.
 */
export const manifestsState: ManifestsStateClass = manifestsStateInstance;
