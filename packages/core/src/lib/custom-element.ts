// Self-contained IIFE entry: registers <triiiceratops-viewer> and bootstraps
// window.Triiiceratops (same-realm plugin exchange + curated shared Svelte runtime).
// Third-party plugins bundle their own runtime — sharing private svelte/internal is only safe across same-release packages.

import { ViewerElement } from './views/ViewerElement.js';
import {
    installBrowserRuntime,
    VIEWER_ELEMENT_TAG,
} from './browser-runtime.js';
import { CORE_VERSION, pluginApiVersion, capabilities } from './plugin/api.js';
import { SHARED_CORE_UTILS } from './shared-core-utils.js';
import { SHARED_SVELTE_RUNTIME } from './shared-svelte-runtime.js';
import { BROWSER_CONTENT_STATE } from './utils/contentState.js';

installBrowserRuntime({
    coreVersion: CORE_VERSION,
    pluginApiVersion,
    capabilities,
    elementCtor: ViewerElement,
    tag: VIEWER_ELEMENT_TAG,
    svelteRuntime: SHARED_SVELTE_RUNTIME,
    coreUtils: SHARED_CORE_UTILS,
    contentState: BROWSER_CONTENT_STATE,
});
