// Self-contained IIFE entry: registers <triiiceratops-viewer> and bootstraps
// window.Triiiceratops (same-realm plugin exchange + shared toolkit and utilities).

import { ViewerElement } from './views/ViewerElement.js';
import {
    installBrowserRuntime,
    VIEWER_ELEMENT_TAG,
} from './browser-runtime.js';
import { CORE_VERSION, pluginApiVersion, capabilities } from './plugin/api.js';
import { SHARED_CORE_UTILS } from './shared-core-utils.js';
import * as ui from './ui.js';
import { BROWSER_CONTENT_STATE } from './utils/contentState.js';

installBrowserRuntime({
    coreVersion: CORE_VERSION,
    pluginApiVersion,
    capabilities,
    elementCtor: ViewerElement,
    tag: VIEWER_ELEMENT_TAG,
    coreUtils: SHARED_CORE_UTILS,
    ui,
    contentState: BROWSER_CONTENT_STATE,
});
