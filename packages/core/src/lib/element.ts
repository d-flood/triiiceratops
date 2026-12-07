// Standards-based ESM entry: importing for side effects registers the
// <triiiceratops-viewer> custom element and bootstraps the browser runtime.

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

export {};
