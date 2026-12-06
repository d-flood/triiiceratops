import { h } from '../../dom';
import { signal } from '../../reactive';
import { getAnnotationId } from '../../utils/iiifIds';
import { AnnotationShapeOverlay } from '../../views/AnnotationShapeOverlay';
import { flushSync, mountTestView } from './mountTestView';

export function mountAnnotationShapeOverlayHost(
    target: HTMLElement,
    props: {
        annotations?: any[];
        annotationsByCanvas?: Record<string, any[]>;
        searchAnnotations?: any[];
        canvases?: any[];
        editorOpen?: boolean;
        showAnnotations?: boolean;
        activeLocale?: string;
        requestEdit?: (annotationId: string) => void;
        canvasToScreen?: (
            point: { x: number; y: number },
            canvasId?: string,
        ) => { x: number; y: number } | null;
    },
) {
    const activeAnnotationId = signal<string | null>(null);
    let tapListeners: ((point: { x: number; y: number }) => void)[] = [];
    let frameListeners: (() => void)[] = [];
    let frameSubscriptions = 0;

    const getByCanvas = () =>
        props.annotationsByCanvas ?? { 'canvas-1': props.annotations ?? [] };
    const getCanvasIds = () => Object.keys(getByCanvas());

    const viewerState: any = {
        config: {},
        manifestId: 'manifest-1',
        get activeLocale() {
            return props.activeLocale ?? 'en';
        },
        get canvasId() {
            return getCanvasIds()[0] ?? null;
        },
        get annotatableCanvasIds() {
            return getCanvasIds();
        },
        get searchAnnotations() {
            return props.searchAnnotations ?? [];
        },
        showSearchPanel: true,
        rendererReady: true,
        hoveredAnnotationId: null,
        get activeAnnotationId() {
            return activeAnnotationId.get();
        },
        setActiveAnnotationId(annotationId: string | null) {
            const cur = activeAnnotationId.peek();
            activeAnnotationId.set(
                annotationId !== null && annotationId === cur
                    ? null
                    : annotationId,
            );
        },
        subscribeSurfaceTap(
            listener: (point: { x: number; y: number }) => void,
        ) {
            tapListeners.push(listener);
            return () => {
                tapListeners = tapListeners.filter((e) => e !== listener);
            };
        },
        get showAnnotations() {
            return props.showAnnotations ?? true;
        },
        get visibleAnnotationIds() {
            return new Set(
                Object.values(getByCanvas())
                    .flat()
                    .map((anno: any) => getAnnotationId(anno)),
            );
        },
        annotationEditBus: {
            activeEditAnnotationId: null,
            requestEdit: (annotationId: string) =>
                props.requestEdit?.(annotationId),
        },
        get pluginMenuButtons() {
            return props.editorOpen
                ? [{ pluginId: 'annotation-editor', isActive: () => true }]
                : [];
        },
        getAnnotations: (_manifestId: string, canvasId: string) =>
            getByCanvas()[canvasId] ?? [],
        getCanvases: () => props.canvases ?? [],
        canvasToScreen: (point: { x: number; y: number }, canvasId?: string) =>
            (props.canvasToScreen ?? ((p) => p))(point, canvasId),
        subscribeFrame(listener: () => void) {
            frameSubscriptions += 1;
            frameListeners.push(listener);
            return () => {
                frameListeners = frameListeners.filter((e) => e !== listener);
            };
        },
    };

    const unmount = mountTestView(target, viewerState, () =>
        h(
            'div',
            'stage',
            h('div', {
                class: 'renderer-root',
                'data-testid': 'stub-renderer',
            }),
            AnnotationShapeOverlay(),
            h(
                'button',
                { type: 'button', 'data-testid': 'stub-chrome' },
                'Zoom in',
            ),
        ),
    );
    flushSync();

    return {
        unmount,
        tapAt(point: { x: number; y: number }) {
            for (const l of [...tapListeners]) l(point);
        },
        selectedAnnotationId: () => activeAnnotationId.peek(),
        tickFrame() {
            for (const l of [...frameListeners]) l();
        },
        frameSubscriptionCount: () => frameSubscriptions,
    };
}

export function mount(
    _comp: unknown,
    opts: { target: HTMLElement; props: Record<string, any> },
) {
    return mountAnnotationShapeOverlayHost(opts.target, opts.props);
}

export async function unmount(app: { unmount: () => void }) {
    app.unmount();
}

export { flushSync };
