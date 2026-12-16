/** Mirrors the viewer fields the editor renders from into its own signals. */
import type { PluginSurface } from '@triiiceratops/plugin-sdk';
import type { ViewerState } from 'triiiceratops';
import { signal } from 'triiiceratops/ui';

export type MirroredViewerState = ViewerState & {
    readonly surfaceOpen: boolean;
};

export class ViewerStateMirror {
    #real: ViewerState;
    #unsubscribe: () => void;
    #manifestId = signal<string | null>(null);
    #canvasId = signal<string | null>(null);
    #annotatableCanvasIds = signal<string[]>([]);
    #surfaceOpen = signal(false);

    constructor(real: ViewerState, surface: PluginSurface) {
        this.#real = real;
        const sync = () => {
            this.#manifestId.set(real.manifestId);
            this.#canvasId.set(real.canvasId);
            this.#annotatableCanvasIds.set(real.annotatableCanvasIds);
            this.#surfaceOpen.set(surface.isOpen);
        };
        sync();
        this.#unsubscribe = real.subscribe(sync);
    }

    get manifestId(): string | null {
        return this.#manifestId.get();
    }

    get canvasId(): string | null {
        return this.#canvasId.get();
    }

    get annotatableCanvasIds(): string[] {
        return this.#annotatableCanvasIds.get();
    }

    get surfaceOpen(): boolean {
        return this.#surfaceOpen.get();
    }

    get annotationEditBus(): ViewerState['annotationEditBus'] {
        return this.#real.annotationEditBus;
    }

    getCanvases(manifestId: string, sequenceIndex?: number): unknown[] {
        return this.#real.getCanvases(manifestId, sequenceIndex);
    }

    getUserAnnotations(manifestId: string, canvasId: string): unknown[] {
        return this.#real.getUserAnnotations(manifestId, canvasId);
    }

    setUserAnnotations(
        manifestId: string,
        canvasId: string,
        annotations: unknown[],
    ): void {
        this.#real.setUserAnnotations(
            manifestId,
            canvasId,
            annotations as Parameters<ViewerState['setUserAnnotations']>[2],
        );
    }

    clearUserAnnotations(manifestId: string, canvasId: string): void {
        this.#real.clearUserAnnotations(manifestId, canvasId);
    }

    getStyleRoot(): Document | ShadowRoot | null {
        return this.#real.getStyleRoot();
    }

    get config(): ViewerState['config'] {
        return this.#real.config;
    }

    get viewportBounds(): ViewerState['viewportBounds'] {
        return this.#real.viewportBounds;
    }

    canvasSize(canvasId?: string): ReturnType<ViewerState['canvasSize']> {
        return this.#real.canvasSize(canvasId);
    }

    canvasToScreen(
        point: Parameters<ViewerState['canvasToScreen']>[0],
        canvasId?: string,
    ): ReturnType<ViewerState['canvasToScreen']> {
        return this.#real.canvasToScreen(point, canvasId);
    }

    screenToCanvas(
        point: Parameters<ViewerState['screenToCanvas']>[0],
        canvasId?: string,
    ): ReturnType<ViewerState['screenToCanvas']> {
        return this.#real.screenToCanvas(point, canvasId);
    }

    subscribeFrame(listener: () => void): () => void {
        return this.#real.subscribeFrame(listener);
    }

    destroy(): void {
        this.#unsubscribe();
    }
}

export function createViewerStateMirror(
    real: ViewerState,
    surface: PluginSurface,
): {
    mirror: MirroredViewerState;
    destroy: () => void;
} {
    const instance = new ViewerStateMirror(real, surface);
    return {
        mirror: instance as unknown as MirroredViewerState,
        destroy: () => instance.destroy(),
    };
}
