/** AV plugin: reader surface is the stage, not the panel. */

import {
    definePlugin,
    type PluginView,
    type SdkPlugin,
} from '@triiiceratops/plugin-sdk';

import { catalog } from './catalog';
import { FILM_STRIP_ICON } from './icons';
import { PLUGIN_META } from './identity';
import { createAvStageManager } from './stages';
import { STYLE_ID, STYLES } from './styles';

const { name: NAME, version: VERSION } = PLUGIN_META;

const view: PluginView = {
    mount(container, context) {
        const releaseStyles = context.styles.install(STYLES, STYLE_ID);

        // The stages exist whether or not the panel is open: the reader watches
        // the canvas, not this chrome.
        let stages;
        try {
            stages = createAvStageManager(context, container);
        } catch (error) {
            releaseStyles();
            throw error;
        }

        // External control (ADR 0018): hosts reach these commands through
        // `viewerState.getPluginState('av')`, the same object the plugin uses.
        context.publishState(stages.avState);

        const panel = container.ownerDocument.createElement('div');
        panel.className = 'tri-av-panel';
        panel.dataset.testid = 'av-panel';
        const transcriptHost = container.ownerDocument.createElement('div');
        panel.append(transcriptHost);
        try {
            container.append(panel);
            stages.setTranscriptHost(transcriptHost);
        } catch (error) {
            // Neither the SDK nor core knows the manager's raw frame
            // subscription, which holds every `<video>` until destroyed.
            stages.destroy();
            panel.remove();
            releaseStyles();
            throw error;
        }

        return () => {
            stages.setTranscriptHost(null);
            panel.remove();
            stages.destroy();
            releaseStyles();
        };
    },
};

/** The audiovisual plugin. Activate it explicitly, per viewer. */
export const AvPlugin: SdkPlugin = definePlugin({
    name: NAME,
    title: 'av_title',
    uiId: PLUGIN_META.uiId,
    version: VERSION,
    coreRange: '^1.0.0-rc.36',
    pluginApiRange: '^1.2.0',
    requiredCapabilities: [
        'canvas-claim',
        'shared-core-utils',
        'transport-chrome',
    ],
    icon: FILM_STRIP_ICON,
    target: 'panel',
    // Transcripts run long: core gives the panel the height its column has left
    // and scrolls it, instead of capping the list at some constant.
    fills: true,
    catalog,
    view,
});
