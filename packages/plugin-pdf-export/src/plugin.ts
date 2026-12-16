import { PANEL_STYLES, pluginView } from '@triiiceratops/plugin-kit';
import { definePlugin, type SdkPlugin } from '@triiiceratops/plugin-sdk';

import { catalog } from './catalog';
import { FILE_PDF_ICON } from './icons';
import { PLUGIN_META } from './identity';
import { Panel } from './Panel';
import { STYLE_ID, STYLES } from './styles';
import type { PdfExportConfig } from './types';

const { name: NAME, version: VERSION } = PLUGIN_META;

/**
 * Create a PDF-export plugin factory with consumer configuration. Activate the
 * returned factory explicitly, per viewer.
 */
export function createPdfExportPlugin(config: PdfExportConfig = {}): SdkPlugin {
    return definePlugin({
        name: NAME,
        title: 'pdf_export_title',
        uiId: 'pdf-export',
        version: VERSION,
        coreRange: '>=1.0.0-rc.0',
        pluginApiRange: '^1.0.0',
        requiredCapabilities: ['shared-core-utils', 'shared-ui'],
        icon: FILE_PDF_ICON,
        target: 'panel',
        catalog,
        view: pluginView((context) => Panel(context, config), PANEL_STYLES, {
            STYLES,
            STYLE_ID,
        }),
    });
}

/** A preconfigured PDF-export plugin (no consumer config). */
export const PdfExportPlugin: SdkPlugin = createPdfExportPlugin();
