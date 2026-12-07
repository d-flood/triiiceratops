import { pluginView } from '@triiiceratops/plugin-kit';
import { definePlugin, type SdkPlugin } from '@triiiceratops/plugin-sdk';
import { onCleanup } from 'triiiceratops/ui';

import { catalog } from './catalog';
import { createFilterController } from './filterController';
import { Flyout } from './Flyout';
import { SLIDERS_ICON } from './icons';
import { STYLE_ID, STYLES } from './styles';

const view = pluginView(
    (context) => {
        // Outlives the flyout's open/close, so slider positions survive a
        // reopen and resets apply whether it is open or not.
        const controller = createFilterController(context);
        onCleanup(() => controller.dispose());
        onCleanup(
            context.viewerState.subscribeSurfaceKey((event) => {
                if (event.key.toLowerCase() !== 'r') return;
                event.preventDefault();
                if (!event.repeat) controller.rotate(event.shiftKey ? -1 : 1);
            }),
        );
        return Flyout(controller, context.locale);
    },
    { STYLES, STYLE_ID },
);

/** The image-manipulation plugin factory. Activate it explicitly, per viewer. */
export const ImageManipulationPlugin: SdkPlugin = definePlugin({
    name: '@triiiceratops/plugin-image-manipulation',
    title: 'image_adjustments_title',
    uiId: 'image-manipulation',
    version: '1.2.0',
    coreRange: '>=1.0.0-rc.0',
    pluginApiRange: '^1.0.0',
    requiredCapabilities: ['shared-ui'],
    icon: SLIDERS_ICON,
    target: 'flyout',
    // A live-editing surface: closes only via its toolbar button, never on a
    // canvas click.
    dismiss: 'explicit',
    catalog,
    view,
});
