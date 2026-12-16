import { PANEL_STYLES, pluginView } from '@triiiceratops/plugin-kit';
import { definePlugin, type SdkPlugin } from '@triiiceratops/plugin-sdk';

import { catalog } from './catalog';
import { DOWNLOAD_ICON } from './icons';
import { PLUGIN_META } from './identity';
import { Panel } from './Panel';

/** The image-download plugin factory. Activate it explicitly, per viewer. */
export const ImageDownloadPlugin: SdkPlugin = definePlugin({
    name: PLUGIN_META.name,
    title: 'image_download_title',
    uiId: 'image-download',
    version: PLUGIN_META.version,
    coreRange: '>=1.0.0-rc.0',
    pluginApiRange: '^1.0.0',
    requiredCapabilities: ['shared-core-utils', 'shared-ui'],
    icon: DOWNLOAD_ICON,
    target: 'panel',
    catalog,
    view: pluginView(Panel, PANEL_STYLES),
});
