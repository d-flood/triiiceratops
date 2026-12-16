// Performance-only custom-element entry. This is built outside dist so the
// renderer counters used by the harness cannot enter the shipped package.
import { ViewerElement } from '../lib/views/ViewerElement';
import {
    installBrowserRuntime,
    VIEWER_ELEMENT_TAG,
} from '../lib/browser-runtime';
import {
    CORE_VERSION,
    capabilities,
    pluginApiVersion,
} from '../lib/plugin/api';
import { setRendererDevtools } from '../lib/renderer/rendererDevtools';
import { SHARED_CORE_UTILS } from '../lib/shared-core-utils';
import * as ui from '../lib/ui';

import { installCanvasRendererHandle } from './canvasRendererHandle';

setRendererDevtools(installCanvasRendererHandle);

installBrowserRuntime({
    coreVersion: CORE_VERSION,
    pluginApiVersion,
    capabilities,
    elementCtor: ViewerElement,
    tag: VIEWER_ELEMENT_TAG,
    coreUtils: SHARED_CORE_UTILS,
    ui,
});
