import { pluginView } from '@triiiceratops/plugin-kit';
import { definePlugin, type SdkPlugin } from '@triiiceratops/plugin-sdk';

import { catalog } from './catalog';
import { ICON } from './icons';
import { PLUGIN_META } from './identity';
import { AnnotationEditor } from './AnnotationEditor';
import { LocalStorageAdapter } from './adapters/LocalStorageAdapter';
import { DRAWING_LAYER_STYLES, EDITOR_STYLES } from './styles';
import { ALL_TOOLS } from './tools';
import type { AnnotationEditorConfig } from './types';

export function createAnnotationEditorPlugin(
    config: AnnotationEditorConfig = {},
): SdkPlugin {
    const view = pluginView(
        (context) => AnnotationEditor(context, config),
        EDITOR_STYLES,
        DRAWING_LAYER_STYLES,
    );

    return definePlugin({
        name: PLUGIN_META.name,
        title: 'annotation_editor_title',
        // Core finds editable shapes by this id.
        uiId: 'annotation-editor',
        version: PLUGIN_META.version,
        coreRange: '>=1.0.0-rc.36',
        pluginApiRange: '^1.0.0',
        requiredCapabilities: ['shared-core-utils', 'shared-ui'],
        icon: ICON,
        target: config.target ?? 'panel',
        dismiss: 'explicit',
        catalog,
        view,
    });
}

export const AnnotationEditorPlugin: SdkPlugin = createAnnotationEditorPlugin({
    adapter: new LocalStorageAdapter(),
    tools: ALL_TOOLS,
    defaultTool: 'rectangle',
});
