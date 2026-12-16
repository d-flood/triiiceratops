/** Arming state shared by the panel and the drawing layer. */
import { signal } from 'triiiceratops/ui';

import type { W3CAnnotation } from './adapters/types';
import type { DrawingTool } from './types';

export class DrawingSession {
    #armedTool = signal<DrawingTool | null>(null);
    #editingAnnotationId = signal<string | null>(null);
    #focusOnEdit = signal(false);

    get armedTool(): DrawingTool | null {
        return this.#armedTool.get();
    }
    set armedTool(tool: DrawingTool | null) {
        this.#armedTool.set(tool);
    }

    get editingAnnotationId(): string | null {
        return this.#editingAnnotationId.get();
    }
    set editingAnnotationId(id: string | null) {
        this.#editingAnnotationId.set(id);
    }

    get focusOnEdit(): boolean {
        return this.#focusOnEdit.get();
    }
    set focusOnEdit(focus: boolean) {
        this.#focusOnEdit.set(focus);
    }

    onCreated: ((annotation: W3CAnnotation) => void) | null = null;

    prepareDraft: ((annotation: W3CAnnotation) => W3CAnnotation) | null = null;

    beforeSave: ((annotation: W3CAnnotation) => Promise<W3CAnnotation>) | null =
        null;

    createWholeCanvasAnnotation: (() => void) | null = null;

    placeDefaultShape: ((tool: DrawingTool) => void) | null = null;

    requestDelete: (() => void) | null = null;

    requestCancelEdit: (() => void) | null = null;

    requestDisarm: (() => void) | null = null;
}
