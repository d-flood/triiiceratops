import { reactiveLocale } from '@triiiceratops/plugin-kit';
import type { PluginContext } from '@triiiceratops/plugin-sdk';
import { onCleanup } from 'triiiceratops/ui';

import { LocalStorageAdapter } from './adapters/LocalStorageAdapter';
import { AnnotationEditorController } from './AnnotationEditorController';
import { AnnotationStore } from './AnnotationStore';
import { registerDrawingLayer } from './drawingLayer';
import { DrawingSession } from './drawingSession';
import { startLoader } from './loader';
import type { AnnotationEditorConfig } from './types';
import { createViewerStateMirror } from './viewerMirror';

/**
 * One activation's editor. The store, display sync and drawing layer belong to
 * the activation, not the panel: core mounts this once and only re-parents it,
 * and annotations stay visible while the panel is closed.
 */
export function AnnotationEditor(
    context: PluginContext,
    config: AnnotationEditorConfig,
): Node {
    const { mirror, destroy } = createViewerStateMirror(
        context.viewerState,
        context.surface,
    );
    onCleanup(destroy);
    const { t } = reactiveLocale(context.locale);

    const fullConfig: AnnotationEditorConfig = {
        ...config,
        adapter: config.adapter ?? new LocalStorageAdapter(),
    };
    const store = new AnnotationStore(fullConfig);
    store.setDisplayState(mirror);
    onCleanup(startLoader(store, context.selectors));

    // The session is what crosses the two trees: the panel arms a tool, the
    // layer takes the surface.
    const session = new DrawingSession();
    onCleanup(
        registerDrawingLayer(context, {
            session,
            store,
            viewerState: mirror,
            t,
        }),
    );

    return AnnotationEditorController({
        config: fullConfig,
        viewerState: mirror,
        store,
        session,
        embedded: true,
        t,
    });
}
