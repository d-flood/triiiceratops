import type { ViewerSelectors } from '@triiiceratops/plugin-sdk';

import type { AnnotationStore } from './AnnotationStore';

/**
 * Keeps the store on the viewer's current canvas. Driven by a selector rather
 * than an effect so display sync continues while core pauses a closed panel.
 */
export function startLoader(
    store: AnnotationStore,
    selectors: ViewerSelectors,
): () => void {
    const canvas = selectors.select((s) =>
        s.manifestId && s.canvasId ? `${s.manifestId}\n${s.canvasId}` : null,
    );
    const load = (key: string | null) => {
        if (!key) return;
        const [manifestId, canvasId] = key.split('\n');
        store.setCanvas(manifestId, canvasId);
        void store.load();
    };
    load(canvas.get());
    const unsubscribe = canvas.subscribe(load);
    return () => {
        unsubscribe();
        store.destroy();
    };
}
