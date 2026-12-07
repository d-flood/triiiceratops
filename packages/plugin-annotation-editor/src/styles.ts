import { definePluginStyles } from '@triiiceratops/plugin-sdk';

import drawingLayerCss from './drawingLayer.css?raw';
import editorCss from './editor.css?raw';

export const EDITOR_STYLES = definePluginStyles(editorCss, 'editor');
export const DRAWING_LAYER_STYLES = definePluginStyles(
    drawingLayerCss,
    'drawing-layer',
);
