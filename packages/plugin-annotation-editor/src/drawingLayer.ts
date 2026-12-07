/** The drawing layer: armed it takes pointer events, disarmed it pans through. */
import type { PluginContext } from '@triiiceratops/plugin-sdk';
import {
    DEFAULT_POINT_DIAMETER,
    observePointDiameter,
} from 'triiiceratops/image-export';
import {
    computed,
    cx,
    effect,
    flushSync,
    h,
    list,
    onCleanup,
    show,
    signal,
    svg,
    mountView,
    untrack,
} from 'triiiceratops/ui';

import type { AnnotationStore } from './AnnotationStore';
import type { W3CAnnotation, W3CSelector } from './adapters/types';
import type { DrawingSession } from './drawingSession';
import {
    editableShape,
    isCommittableGeometry,
    selectorForGeometry,
    withEditedGeometry,
    type EditableGeometry,
} from './editableShape';
import {
    canvasPixelPoint,
    canvasRectToScreenRect,
    centredRect,
    DEFAULT_SHAPE_VIEW_FRACTION,
    ellipseVertices,
    geometriesEqual,
    HANDLE_HIT_RADIUS,
    handleAtPoint,
    inflateRect,
    insertVertex,
    insertVertexAfter,
    isDrawableRect,
    isHandleId,
    MIN_POLYGON_VERTICES,
    moveRect,
    movePolygon,
    moveVertex,
    nearestEdgeInsertIndex,
    normaliseRect,
    nudgeDelta,
    POINT_HANDLE_ID,
    pointHandles,
    polygonBounds,
    polygonContainsPoint,
    polygonHandles,
    rectContainsPoint,
    rectHandles,
    removeVertex,
    resizeRect,
    screenDragToCanvasRect,
    screenPointToCanvasPixel,
    translatePoint,
    triangleVertices,
    type Handle,
    type HandleId,
    type Point,
    type PointHandleId,
    type Rect,
} from './geometry';
import { defaultT, type TFn } from './i18n';
import type { DrawingTool } from './types';
import type { MirroredViewerState } from './viewerMirror';

type AnyHandleId = HandleId | number | PointHandleId;

/**
 * The tools this layer takes the surface for. Whole canvas is absent: it has no
 * gesture, so it creates on activation and the reader can still pan while it
 * is armed.
 */
const DRAWING_TOOLS: DrawingTool[] = [
    'rectangle',
    'ellipse',
    'polygon',
    'point',
];

/**
 * How close, in canvas pixels, two clicks have to be to count as the same one:
 * a double-click's two `pointerdown`s project to the same canvas point, so the
 * slop is for nothing but floating point.
 */
const COINCIDENT_VERTEX_CANVAS_PX = 0.5;

/** Letters, because core binds `+ = - _ 0 Home` for zoom and the arrows for pan. */
const VERTEX_INSERT_KEY = 'i';
const VERTEX_REMOVE_KEY = 'x';

const boxStyle = (rect: Rect): string =>
    `left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px;`;

/** Waits for pending reactive DOM writes, so a freshly derived shape can be focused. */
async function settled(): Promise<void> {
    await Promise.resolve();
    flushSync();
}

export function DrawingLayer(props: {
    session: DrawingSession;
    store: AnnotationStore;
    viewerState: MirroredViewerState;
    t?: TFn;
}): Node {
    const { session, store, viewerState } = props;
    const t = props.t ?? defaultT;

    /**
     * The box being dragged, in the target canvas's own coordinates. It carries
     * the tool because a rectangle commits a fragment and an ellipse an
     * inscribed polygon.
     */
    const draft = signal<{
        canvasId: string;
        tool: DrawingTool;
        rect: Rect;
    } | null>(null);

    // Drag bookkeeping: nothing renders from these.
    let dragOrigin: Point | null = null;
    let dragCanvasId: string | null = null;
    let dragTool: DrawingTool | null = null;
    let dragPointerId: number | null = null;

    const polygonDraft = signal<{ canvasId: string; points: Point[] } | null>(
        null,
    );
    const polygonCursor = signal<Point | null>(null);

    /**
     * Bumped on every rendered frame: the projection reads the renderer through
     * non-reactive queries, so this is what reprojects the shapes as the image
     * moves.
     */
    const frame = signal(0);
    onCleanup(viewerState.subscribeFrame(() => frame.set(frame.peek() + 1)));

    /**
     * The point marker's diameter in screen pixels, measured from core's
     * `--tri-annotation-point-size` so an open point is the size it is at rest.
     */
    const pointMarkerSize = signal(DEFAULT_POINT_DIAMETER);

    const armed = computed(
        () =>
            session.armedTool !== null &&
            DRAWING_TOOLS.includes(session.armedTool),
    );

    /** Space is down: the reader wants the renderer's pan back for a moment. */
    const spaceHeld = signal(false);

    /** Holding Space subtracts from being armed rather than disarming. */
    const drawing = computed(() => armed.get() && !spaceHeld.get());

    const previewRect = computed(() => {
        frame.get();
        const current = draft.get();
        if (!current) return null;
        return canvasRectToScreenRect(current.rect, (point) =>
            viewerState.canvasToScreen(point, current.canvasId),
        );
    });

    /** The vertices clicked so far, plus the edge running to the pointer. */
    const polygonPreview = computed(() => {
        frame.get();
        const drafted = polygonDraft.get();
        if (!drafted) return null;
        const points: Point[] = [];
        for (const point of drafted.points) {
            const screen = viewerState.canvasToScreen(point, drafted.canvasId);
            if (!screen) return null;
            points.push(screen);
        }
        const cursorAt = polygonCursor.get();
        const cursor = cursorAt
            ? viewerState.canvasToScreen(cursorAt, drafted.canvasId)
            : null;
        return { points, cursor };
    });

    /**
     * A pointer event in the stage's coordinates — the space `canvasToScreen`
     * answers in. The root fills core's `inset: 0` overlay wrapper, so its box
     * IS the stage's.
     */
    function stagePoint(event: MouseEvent): Point {
        const box = root.getBoundingClientRect();
        return { x: event.clientX - box.left, y: event.clientY - box.top };
    }

    function canvasScreenRect(canvasId: string): Rect | null {
        const size = viewerState.canvasSize(canvasId);
        if (!size) return null;
        const topLeft = viewerState.canvasToScreen({ x: 0, y: 0 }, canvasId);
        const bottomRight = viewerState.canvasToScreen(
            { x: size.width, y: size.height },
            canvasId,
        );
        if (!topLeft || !bottomRight) return null;
        return normaliseRect(topLeft, bottomRight);
    }

    /**
     * The canvas a gesture beginning here belongs to. Only annotatable canvases
     * qualify: a canvas claim takes an AV canvas out of that list.
     */
    function canvasUnder(point: Point): string | null {
        for (const canvasId of viewerState.annotatableCanvasIds) {
            const rect = canvasScreenRect(canvasId);
            if (rect && rectContainsPoint(rect, point)) return canvasId;
        }
        return null;
    }

    function updateDraft(to: Point): void {
        if (!dragOrigin || !dragCanvasId || !dragTool) return;
        const canvasId = dragCanvasId;
        const tool = dragTool;
        const rect = screenDragToCanvasRect(dragOrigin, to, (point) =>
            viewerState.screenToCanvas(point, canvasId),
        );
        if (rect) draft.set({ canvasId, tool, rect });
    }

    function endDrag(): void {
        if (dragPointerId !== null && root.hasPointerCapture(dragPointerId)) {
            root.releasePointerCapture(dragPointerId);
        }
        dragOrigin = null;
        dragCanvasId = null;
        dragTool = null;
        dragPointerId = null;
    }

    /** Abandon the box drag in progress; a half-clicked polygon is untouched. */
    function cancelDraft(): void {
        endDrag();
        draft.set(null);
    }

    /** Escape discards the whole in-progress polygon, not just its last vertex. */
    function abandonDrawing(): void {
        cancelDraft();
        polygonDraft.set(null);
        polygonCursor.set(null);
    }

    /**
     * The first vertex fixes the canvas; later ones project through it, so an
     * outline can be finished with the image panned to where it started off
     * screen.
     */
    function addPolygonVertex(point: Point): void {
        const current = polygonDraft.get();
        const canvasId = current?.canvasId ?? canvasUnder(point);
        if (!canvasId) return;
        const vertex = viewerState.screenToCanvas(point, canvasId);
        if (!vertex) return;
        polygonDraft.set({
            canvasId,
            points: [...(current?.points ?? []), vertex],
        });
        polygonCursor.set(vertex);
    }

    function withoutCoincidentTail(points: readonly Point[]): Point[] {
        if (points.length < 2) return [...points];
        const last = points[points.length - 1];
        const previous = points[points.length - 2];
        return Math.hypot(last.x - previous.x, last.y - previous.y) <=
            COINCIDENT_VERTEX_CANVAS_PX
            ? points.slice(0, -1)
            : [...points];
    }

    /**
     * A double-click has already added a vertex on top of the one it closes at,
     * so a coincident tail is dropped first. Below three vertices the close is
     * refused rather than the clicks discarded.
     */
    function closePolygon(): void {
        const drafted = polygonDraft.get();
        if (!drafted) return;
        const points = withoutCoincidentTail(drafted.points);
        if (points.length < MIN_POLYGON_VERTICES) return;
        polygonDraft.set(null);
        polygonCursor.set(null);
        void commitPolygon(drafted.canvasId, points);
    }

    function handlePointerDown(event: PointerEvent): void {
        if (!drawing.get() || event.button !== 0) return;
        if (session.armedTool === 'polygon') {
            addPolygonVertex(stagePoint(event));
            return;
        }
        if (session.armedTool === 'point') {
            void commitPoint(stagePoint(event));
            return;
        }
        if (dragPointerId !== null) return;
        const point = stagePoint(event);
        const canvasId = canvasUnder(point);
        if (!canvasId || !session.armedTool) return;

        dragOrigin = point;
        dragCanvasId = canvasId;
        dragTool = session.armedTool;
        dragPointerId = event.pointerId;
        // Captured so a drag that leaves the surface still finishes here.
        root.setPointerCapture(event.pointerId);
        updateDraft(point);
    }

    function handlePointerMove(event: PointerEvent): void {
        const drafted = polygonDraft.get();
        if (drafted) {
            polygonCursor.set(
                viewerState.screenToCanvas(stagePoint(event), drafted.canvasId),
            );
            return;
        }
        if (event.pointerId !== dragPointerId) return;
        updateDraft(stagePoint(event));
    }

    function handlePointerUp(event: PointerEvent): void {
        if (event.pointerId !== dragPointerId) return;
        updateDraft(stagePoint(event));
        const committed = draft.get();
        endDrag();
        draft.set(null);
        if (committed) void commitBox(committed);
    }

    function handlePointerCancel(event: PointerEvent): void {
        if (event.pointerId !== dragPointerId) return;
        cancelDraft();
    }

    function handleDoubleClick(): void {
        if (!drawing.get() || session.armedTool !== 'polygon') return;
        closePolygon();
    }

    /** The body editor is a sibling of this layer, and Space there is a space. */
    function isTypingTarget(target: EventTarget | null): boolean {
        if (!(target instanceof HTMLElement)) return false;
        if (target.isContentEditable) return true;
        return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
    }

    function handleKeyDown(event: KeyboardEvent): void {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        // On the window, `target` is retargeted to a shadow host.
        if (isTypingTarget(event.composedPath()[0] ?? event.target)) return;

        if (event.key === 'Escape') {
            // A placed keyboard shape or an open edit is cancelled with the
            // tool left lit, so a second press leaves the mode; otherwise one
            // press discards the pointer's drawing and disarms.
            if (creating.get()) {
                creating.set(null);
                return;
            }
            if (editing.get()) {
                cancelEditDrag();
                session.requestCancelEdit?.();
                return;
            }
            abandonDrawing();
            session.requestDisarm?.();
            return;
        }

        if (!armed.get()) return;

        if (event.key === 'Enter' && polygonDraft.get()) {
            // Focus is still on the panel button that armed the tool, and Enter
            // there would re-arm rather than close.
            event.preventDefault();
            closePolygon();
            return;
        }

        if (event.key !== ' ') return;
        // Suppressed on every repeat: unhandled, Space scrolls the page and
        // activates the panel button that armed the tool.
        event.preventDefault();
        if (event.repeat) return;
        // A captured drag cannot become the renderer's pan, so it is discarded.
        cancelDraft();
        spaceHeld.set(true);
    }

    function handleKeyUp(event: KeyboardEvent): void {
        if (event.key !== ' ') return;
        event.preventDefault();
        spaceHeld.set(false);
    }

    function releaseSpace(): void {
        spaceHeld.set(false);
    }

    /*
     * Space and Escape are heard on the window: the layer is not focusable and
     * core returns focus to the renderer root after a press on it. Bound only
     * while a tool is armed or an annotation is open, so both are the page's
     * keys at every other moment.
     */
    const listening = computed(() => armed.get() || editing.get() !== null);
    effect(() => {
        if (!listening.get()) {
            untrack(() => spaceHeld.set(false));
            return;
        }
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        // A keyup that lands on another window never arrives.
        window.addEventListener('blur', releaseSpace);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('blur', releaseSpace);
            spaceHeld.set(false);
        };
    });

    /*
     * A closed panel has no armed tool: arming makes the whole image a drawing
     * surface and the panel is what accounts for that. Held as an invariant over
     * `surfaceOpen`, because core only re-parents this plugin's content when the
     * panel closes. A close commits nothing.
     */
    effect(() => {
        if (viewerState.surfaceOpen) return;
        untrack(() => {
            cancelEditDrag();
            session.requestCancelEdit?.();
            session.requestDisarm?.();
        });
    });

    /**
     * The id the in-flight create will end up under: the store swaps a local id
     * for a server-assigned one before `persist` resolves, and the body editor
     * has to open on the canonical one.
     */
    let pendingCreateId: string | null = null;
    const previousReconcile = store.onReconcileId;
    store.onReconcileId = (oldId, canonical) => {
        if (pendingCreateId === oldId) pendingCreateId = canonical.id;
        previousReconcile?.(oldId, canonical);
    };
    onCleanup(() => {
        store.onReconcileId = previousReconcile;
    });

    /** Every write goes through the host's `beforeSave`, reshapes included. */
    async function saveAnnotation(annotation: W3CAnnotation): Promise<boolean> {
        return await store.persist(
            session.beforeSave
                ? await session.beforeSave(annotation)
                : annotation,
        );
    }

    /** Persist a committed canvas-space shape and hand it to the panel for a body. */
    async function persistShape(
        canvasId: string,
        selector: W3CSelector | null,
    ): Promise<void> {
        // The store is scoped to one canvas; a shape on another visible canvas
        // would be filed under the wrong key.
        if (store.currentCanvasId !== canvasId) return;

        const annotation: W3CAnnotation = {
            '@context': 'http://www.w3.org/ns/anno.jsonld',
            id: `temp-${crypto.randomUUID()}`,
            type: 'Annotation',
            body: [],
            // A whole-canvas annotation carries no selector: a page-sized
            // `xywh` would be drawn as a rectangle over the whole image.
            target: {
                type: 'SpecificResource',
                source: canvasId,
                ...(selector ? { selector } : {}),
            },
        };

        // The host's draft may carry an id of its own, so track the prepared one.
        const drafted = session.prepareDraft?.(annotation) ?? annotation;
        pendingCreateId = drafted.id;
        const ok = await saveAnnotation(drafted);
        const createdId = pendingCreateId;
        pendingCreateId = null;
        if (!ok || !createdId) return;

        session.onCreated?.(store.get(createdId) ?? drafted);
    }

    /**
     * A finished box drag: a rectangle persists the box as a fragment, an
     * ellipse the polygon inscribed in it (ADR 0022).
     */
    async function commitBox(committed: {
        canvasId: string;
        tool: DrawingTool;
        rect: Rect;
    }): Promise<void> {
        // Hand jitter, not a region.
        if (!isDrawableRect(committed.rect)) return;
        await persistShape(
            committed.canvasId,
            selectorForGeometry(
                committed.tool === 'ellipse'
                    ? {
                          kind: 'polygon',
                          points: ellipseVertices(committed.rect),
                      }
                    : { kind: 'rect', rect: committed.rect },
            ),
        );
    }

    /** A true `PointSelector` at the click, never a tiny rectangle (ADR 0004). */
    async function commitPoint(at: Point): Promise<void> {
        const canvasId = canvasUnder(at);
        if (!canvasId) return;
        const point = screenPointToCanvasPixel(at, (screen) =>
            viewerState.screenToCanvas(screen, canvasId),
        );
        if (!point) return;
        await persistShape(
            canvasId,
            selectorForGeometry({ kind: 'point', point }),
        );
    }

    // Lives here so every creation shares one id-reconciliation and handoff path.
    session.createWholeCanvasAnnotation = () => {
        const canvasId = store.currentCanvasId;
        if (canvasId) void persistShape(canvasId, null);
    };
    onCleanup(() => {
        session.createWholeCanvasAnnotation = null;
    });

    async function commitPolygon(
        canvasId: string,
        points: readonly Point[],
    ): Promise<void> {
        const geometry: EditableGeometry = {
            kind: 'polygon',
            points: [...points],
        };
        if (!isCommittableGeometry(geometry)) return;
        await persistShape(canvasId, selectorForGeometry(geometry));
    }

    /*
     * ===== Editing a persisted annotation =====
     *
     * Core renders and selects the whole persisted set; this layer renders the
     * ONE annotation open for editing, with its handles (ADR 0002).
     */

    /**
     * Derived from the store's own copy, so an undo or redo re-projects here.
     * `editableShape` declining keeps the suppression honest: a shape this layer
     * cannot draw is never opened.
     */
    const editing = computed(() => {
        const id = session.editingAnnotationId;
        if (!id) return null;
        const annotation = store.get(id);
        if (!annotation) return null;
        const shape = editableShape(annotation);
        return shape ? { id, annotation, ...shape } : null;
    });

    /**
     * A shape the keyboard placed and the reader has not committed yet, in
     * canvas space. Keyboard creation is place-then-shape, so it goes through
     * the same editing verbs as a stored shape.
     */
    const creating = signal<{
        canvasId: string;
        geometry: EditableGeometry;
    } | null>(null);

    /**
     * The one shape this layer draws handles on. `annotation` is `null` for an
     * uncommitted keyboard shape.
     */
    const underEdit = computed(
        (): { canvasId: string; annotation: W3CAnnotation | null } | null => {
            const placed = creating.get();
            if (placed) return { canvasId: placed.canvasId, annotation: null };
            const open = editing.get();
            return open
                ? { canvasId: open.canvasId, annotation: open.annotation }
                : null;
        },
    );

    /**
     * A tool's default geometry at the centre of the view; `null` when the
     * centre is off the store's canvas, like a drag beginning in the letterbox.
     */
    function defaultGeometry(
        tool: DrawingTool,
        canvasId: string,
    ): EditableGeometry | null {
        const bounds = viewerState.viewportBounds;
        const size = viewerState.canvasSize(canvasId);
        if (!bounds || !size) return null;
        const centre = {
            x: bounds.x + bounds.width / 2,
            y: bounds.y + bounds.height / 2,
        };
        if (
            !rectContainsPoint(
                { x: 0, y: 0, width: size.width, height: size.height },
                centre,
            )
        ) {
            return null;
        }
        if (tool === 'point') {
            return { kind: 'point', point: canvasPixelPoint(centre) };
        }
        const box = centredRect(
            centre,
            bounds.width * DEFAULT_SHAPE_VIEW_FRACTION,
            bounds.height * DEFAULT_SHAPE_VIEW_FRACTION,
        );
        if (tool === 'rectangle') return { kind: 'rect', rect: box };
        if (tool === 'ellipse') {
            return { kind: 'polygon', points: ellipseVertices(box) };
        }
        // A triangle IS the start of an outline; there is no keyboard
        // vertex-placement mode.
        return { kind: 'polygon', points: triangleVertices(box) };
    }

    // Called by the controller for keyboard arming only: a pointer user goes on
    // to describe the region themselves.
    session.placeDefaultShape = (tool) => {
        const canvasId = store.currentCanvasId;
        if (!canvasId) return;
        const geometry = defaultGeometry(tool, canvasId);
        if (!geometry) return;
        abandonDrawing();
        creating.set({ canvasId, geometry });
        void focusShape();
    };
    onCleanup(() => {
        session.placeDefaultShape = null;
    });

    // Leaving the armed state abandons everything uncommitted.
    effect(() => {
        if (armed.get()) return;
        untrack(() => {
            abandonDrawing();
            creating.set(null);
        });
    });

    /** Core's overlay drops exactly this annotation while the id is set. */
    const editingId = computed(() => editing.get()?.id ?? null);
    effect(() => {
        const id = editingId.get();
        viewerState.annotationEditBus.activeEditAnnotationId = id;
        return () => {
            viewerState.annotationEditBus.activeEditAnnotationId = null;
        };
    });

    /**
     * The geometry a drag or nudge is producing, keyed by the annotation it was
     * made for, so an abandoned draft can neither be drawn on nor committed to
     * whatever is opened next.
     */
    const editDraft = signal<{
        annotationId: string;
        geometry: EditableGeometry;
    } | null>(null);

    function setEditDraft(geometry: EditableGeometry): void {
        const annotationId = editing.get()?.id;
        if (!annotationId) return;
        editDraft.set({ annotationId, geometry });
    }

    const draftGeometry = computed(() => {
        const current = editDraft.get();
        return current && current.annotationId === editing.get()?.id
            ? current.geometry
            : null;
    });

    let editDrag: {
        pointerId: number;
        /** A selection change mid-drag ends it. */
        annotationId: string | null;
        /** An edge, a vertex index, a point's handle, or `null` for a move. */
        handle: AnyHandleId | null;
        origin: Point;
        start: EditableGeometry;
    } | null = null;

    /** The drag or nudge in progress, else the placed shape, else the stored one. */
    const editGeometry = computed(
        () =>
            draftGeometry.get() ??
            creating.get()?.geometry ??
            editing.get()?.geometry ??
            null,
    );

    const editScreen = computed((): EditableGeometry | null => {
        frame.get();
        const geometry = editGeometry.get();
        const target = underEdit.get();
        if (!target || !geometry) return null;
        const canvasId = target.canvasId;
        if (geometry.kind === 'point') {
            const point = viewerState.canvasToScreen(geometry.point, canvasId);
            return point ? { kind: 'point', point } : null;
        }
        if (geometry.kind === 'rect') {
            const rect = canvasRectToScreenRect(geometry.rect, (point) =>
                viewerState.canvasToScreen(point, canvasId),
            );
            return rect ? { kind: 'rect', rect } : null;
        }
        const points: Point[] = [];
        for (const point of geometry.points) {
            const screen = viewerState.canvasToScreen(point, canvasId);
            if (!screen) return null;
            points.push(screen);
        }
        return { kind: 'polygon', points };
    });

    /** A point's box is the marker's, so its grabbable area matches what is seen. */
    const editBounds = computed((): Rect | null => {
        const screen = editScreen.get();
        if (screen === null) return null;
        if (screen.kind === 'rect') return screen.rect;
        if (screen.kind === 'polygon') return polygonBounds(screen.points);
        const size = pointMarkerSize.get();
        return {
            x: screen.point.x - size / 2,
            y: screen.point.y - size / 2,
            width: size,
            height: size,
        };
    });

    const editHandles = computed((): Handle<AnyHandleId>[] => {
        const screen = editScreen.get();
        if (!screen) return [];
        if (screen.kind === 'rect') return rectHandles(screen.rect);
        if (screen.kind === 'polygon') return polygonHandles(screen.points);
        return pointHandles(screen.point);
    });

    /**
     * The shape grown by the handle hit radius. Only this box takes pointer
     * events, which is what keeps editing non-modal.
     */
    const editHitBox = computed(() => {
        const bounds = editBounds.get();
        return bounds ? inflateRect(bounds, HANDLE_HIT_RADIUS) : null;
    });

    /** A polygon is tested against its outline: a concave notch is outside it. */
    function editContainsPoint(point: Point): boolean {
        const screen = editScreen.get();
        if (!screen) return false;
        if (screen.kind === 'rect')
            return rectContainsPoint(screen.rect, point);
        if (screen.kind === 'polygon') {
            return polygonContainsPoint(screen.points, point);
        }
        return (
            Math.hypot(screen.point.x - point.x, screen.point.y - point.y) <=
            pointMarkerSize.get() / 2
        );
    }

    function editCanvasPoint(event: MouseEvent): Point | null {
        const target = underEdit.get();
        if (!target) return null;
        return viewerState.screenToCanvas(stagePoint(event), target.canvasId);
    }

    let editSurface: HTMLDivElement | undefined;

    function endEditDrag(): void {
        if (
            editDrag &&
            editSurface?.hasPointerCapture(editDrag.pointerId) === true
        ) {
            editSurface.releasePointerCapture(editDrag.pointerId);
        }
        editDrag = null;
    }

    function cancelEditDrag(): void {
        endEditDrag();
        editDraft.set(null);
    }

    function handleEditPointerDown(event: PointerEvent): void {
        // While a tool is armed a drag over the shape draws a new one.
        if (drawing.get() || event.button !== 0 || editDrag) return;
        const geometry = editGeometry.get();
        const target = underEdit.get();
        if (!target || !editScreen.get() || !geometry) return;

        const point = stagePoint(event);
        const handle = handleAtPoint(editHandles.get(), point);
        // The margin that makes handles reachable, and nothing to do.
        if (handle === null && !editContainsPoint(point)) return;

        const origin = editCanvasPoint(event);
        if (!origin) return;

        editDrag = {
            pointerId: event.pointerId,
            annotationId: target.annotation?.id ?? null,
            handle,
            origin,
            start: geometry,
        };
        // A reshape routinely ends well outside the shape it started on.
        editSurface?.setPointerCapture(event.pointerId);
    }

    function handleEditPointerMove(event: PointerEvent): void {
        if (!editDrag || event.pointerId !== editDrag.pointerId) return;
        if (
            editDrag.annotationId !== (underEdit.get()?.annotation?.id ?? null)
        ) {
            cancelEditDrag();
            return;
        }
        const to = editCanvasPoint(event);
        if (!to) return;
        const delta = {
            x: to.x - editDrag.origin.x,
            y: to.y - editDrag.origin.y,
        };
        const start = editDrag.start;
        if (start.kind === 'point') {
            setEditDraft({ kind: 'point', point: to });
            return;
        }
        if (start.kind === 'rect') {
            setEditDraft({
                kind: 'rect',
                rect: isHandleId(editDrag.handle)
                    ? resizeRect(start.rect, editDrag.handle, to)
                    : moveRect(start.rect, delta),
            });
            return;
        }
        setEditDraft({
            kind: 'polygon',
            points:
                typeof editDrag.handle === 'number'
                    ? moveVertex(start.points, editDrag.handle, to)
                    : movePolygon(start.points, delta),
        });
    }

    function handleEditPointerUp(event: PointerEvent): void {
        if (!editDrag || event.pointerId !== editDrag.pointerId) return;
        handleEditPointerMove(event);
        const edited = draftGeometry.get();
        const annotation = underEdit.get()?.annotation ?? null;
        endEditDrag();
        editDraft.set(null);
        if (edited && annotation) void commitEdit(annotation, edited);
    }

    function handleEditPointerCancel(event: PointerEvent): void {
        if (!editDrag || event.pointerId !== editDrag.pointerId) return;
        cancelEditDrag();
    }

    /**
     * On a vertex it removes that vertex; elsewhere inside the outline it
     * inserts one on the nearest edge. The hit margin is not insertion
     * territory.
     */
    function handleEditDoubleClick(event: MouseEvent): void {
        const geometry = editGeometry.get();
        const annotation = underEdit.get()?.annotation;
        const screen = editScreen.get();
        if (drawing.get() || !annotation || geometry?.kind !== 'polygon')
            return;
        if (screen?.kind !== 'polygon') return;

        const point = stagePoint(event);
        const vertex = handleAtPoint(polygonHandles(screen.points), point);
        if (vertex !== null) {
            const points = removeVertex(geometry.points, vertex);
            // Refused at three vertices: fewer is a line, not a region.
            if (points)
                void commitEdit(annotation, { kind: 'polygon', points });
            return;
        }

        if (!polygonContainsPoint(screen.points, point)) return;
        const at = editCanvasPoint(event);
        if (!at) return;
        void commitEdit(annotation, {
            kind: 'polygon',
            points: insertVertex(
                geometry.points,
                nearestEdgeInsertIndex(geometry.points, at),
                at,
            ),
        });
    }

    /** Through the store's normal write path, so undo/redo applies to a reshape. */
    async function commitEdit(
        annotation: W3CAnnotation,
        geometry: EditableGeometry,
    ): Promise<void> {
        // A plain click or a net-zero nudge would cost an adapter write and an
        // undo entry for nothing.
        const stored = editableShape(annotation)?.geometry;
        if (stored && geometriesEqual(stored, geometry)) return;
        if (!isCommittableGeometry(geometry)) return;
        await saveAnnotation(withEditedGeometry(annotation, geometry));
    }

    /*
     * A replay of the annotation under edit: a drag in flight would overwrite
     * what the replay restored, and a replayed delete leaves nothing to edit.
     */
    const previousReplay = store.onReplay;
    store.onReplay = (affectedId, annotation) => {
        if (affectedId === session.editingAnnotationId) {
            cancelEditDrag();
            // Closed through the controller: the panel's selection is what the
            // body editor hangs off, and a body save would re-create it.
            if (!annotation) session.requestCancelEdit?.();
        }
        previousReplay?.(affectedId, annotation);
    };
    onCleanup(() => {
        store.onReplay = previousReplay;
    });

    /*
     * ===== The keyboard verbs =====
     *
     * Bound on the shape's own box rather than the window. Core's pan and zoom
     * keys are bound on the renderer root, a sibling of this layer, so a key
     * with a handle focused never reaches the renderer and vice versa.
     */

    function handleFromTarget(target: EventTarget | null): AnyHandleId | null {
        if (!(target instanceof HTMLElement)) return null;
        const id = target.dataset.handle;
        if (id === undefined) return null;
        if (isHandleId(id) || id === POINT_HANDLE_ID) return id;
        const index = Number(id);
        return Number.isInteger(index) ? index : null;
    }

    /** A placed shape is edited in place; a persisted one accumulates a draft. */
    function setEditGeometry(geometry: EditableGeometry): void {
        const placed = creating.get();
        if (placed) creating.set({ ...placed, geometry });
        else setEditDraft(geometry);
    }

    function nudge(
        geometry: EditableGeometry,
        handle: AnyHandleId | null,
        delta: Point,
    ): void {
        if (geometry.kind === 'point') {
            setEditGeometry({
                kind: 'point',
                point: translatePoint(geometry.point, delta),
            });
            return;
        }
        if (geometry.kind === 'rect') {
            if (!isHandleId(handle)) {
                setEditGeometry({
                    kind: 'rect',
                    rect: moveRect(geometry.rect, delta),
                });
                return;
            }
            // Through the pointer's resize, aimed where the handle would be
            // after the step, so a nudged and a dragged edge cannot disagree.
            const from = rectHandles(geometry.rect).find(
                (candidate) => candidate.id === handle,
            );
            if (!from) return;
            setEditGeometry({
                kind: 'rect',
                rect: resizeRect(
                    geometry.rect,
                    handle,
                    translatePoint(from, delta),
                ),
            });
            return;
        }
        if (typeof handle !== 'number') {
            setEditGeometry({
                kind: 'polygon',
                points: movePolygon(geometry.points, delta),
            });
            return;
        }
        const vertex = geometry.points[handle];
        if (!vertex) return;
        setEditGeometry({
            kind: 'polygon',
            points: moveVertex(
                geometry.points,
                handle,
                translatePoint(vertex, delta),
            ),
        });
    }

    /** Enter: a placed shape becomes an annotation; a persisted one takes its nudges. */
    async function commitUnderEdit(): Promise<void> {
        const geometry = editGeometry.get();
        if (!geometry) return;
        const placed = creating.get();
        if (placed) {
            creating.set(null);
            if (!isCommittableGeometry(geometry)) return;
            await persistShape(placed.canvasId, selectorForGeometry(geometry));
            return;
        }
        const annotation = underEdit.get()?.annotation;
        if (!annotation) return;
        editDraft.set(null);
        await commitEdit(annotation, geometry);
    }

    async function insertVertexAt(
        geometry: EditableGeometry,
        index: number,
    ): Promise<void> {
        if (geometry.kind !== 'polygon') return;
        const points = insertVertexAfter(geometry.points, index);
        if (!points) return;
        setEditGeometry({ kind: 'polygon', points });
        await focusHandle(index + 1);
    }

    /** Focus moves to the previous vertex, never to nothing. */
    async function removeVertexAt(
        geometry: EditableGeometry,
        index: number,
    ): Promise<void> {
        if (geometry.kind !== 'polygon') return;
        const points = removeVertex(geometry.points, index);
        if (!points) return;
        setEditGeometry({ kind: 'polygon', points });
        await focusHandle(Math.max(0, index - 1));
    }

    function handleShapeKeyDown(event: KeyboardEvent): void {
        // Shift is ours, the larger step; other modifiers belong to the browser.
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const geometry = editGeometry.get();
        if (!geometry) return;
        const handle = handleFromTarget(event.target);

        const delta = nudgeDelta(event.key, event.shiftKey);
        if (delta) {
            // An unhandled arrow scrolls the page.
            event.preventDefault();
            nudge(geometry, handle, delta);
            return;
        }

        if (event.key === 'Enter') {
            event.preventDefault();
            void commitUnderEdit();
            return;
        }

        if (event.key === 'Delete' || event.key === 'Backspace') {
            // Backspace because Apple keyboards have no Delete; suppressed
            // because it is a history-back gesture in some setups.
            event.preventDefault();
            if (underEdit.get()?.annotation) session.requestDelete?.();
            return;
        }

        if (event.key === VERTEX_INSERT_KEY && typeof handle === 'number') {
            void insertVertexAt(geometry, handle);
            return;
        }

        if (event.key === VERTEX_REMOVE_KEY && typeof handle === 'number') {
            void removeVertexAt(geometry, handle);
        }
    }

    /*
     * Focus follows the shape: the handles live in an overlay layer far down the
     * tab order. Tab itself is left to the browser — the handles are ordinary
     * buttons in handle order.
     */
    async function focusShape(): Promise<void> {
        await settled();
        const surface = editSurface;
        if (!surface) return;
        // The move affordance first: placing is the first thing a reader does.
        const move = surface.querySelector<HTMLElement>(
            '[data-testid="annotation-edit-body"]',
        );
        const fallback = surface.querySelector<HTMLElement>(
            '[data-testid="annotation-edit-handle"]',
        );
        (move ?? fallback)?.focus();
    }

    // A tapped shape too: its handles are two derivations downstream of the tap.
    effect(() => {
        if (!underEdit.get()?.annotation || !session.focusOnEdit) return;
        untrack(() => {
            session.focusOnEdit = false;
            void focusShape();
        });
    });

    async function focusHandle(id: AnyHandleId): Promise<void> {
        await settled();
        editSurface
            ?.querySelector<HTMLElement>(`[data-handle="${id}"]`)
            ?.focus();
    }

    function handleLabel(id: AnyHandleId): string {
        if (typeof id === 'number') {
            return t('annotation_editor_handle_vertex', { index: id + 1 });
        }
        if (id === POINT_HANDLE_ID) return t('annotation_editor_handle_point');
        return t('annotation_editor_handle_resize', {
            edge: t(`annotation_editor_edge_${id}`),
        });
    }

    const editView = computed(() => {
        const target = underEdit.get();
        const screen = editScreen.get();
        const bounds = editBounds.get();
        const hitBox = editHitBox.get();
        return target && screen && bounds && hitBox
            ? { target, screen, bounds, hitBox }
            : null;
    });

    type EditView = NonNullable<ReturnType<typeof editView.get>>;

    /*
     * The annotation under edit, drawn once: core's overlay drops it while the
     * edit channel names it. The hit box takes the gesture and the children take
     * none, so `handleAtPoint` decides which control point a pointer reached —
     * on a small shape the topmost handle is not the nearest. They are buttons
     * for focus and accessible names (ADR 0021).
     */
    function editShapeView(view: () => EditView): Node {
        const node = h(
            'div',
            {
                class: () =>
                    cx('tri-ae-edit-shape', armed.get() && 'tri-ae-inert'),
                'data-testid': 'annotation-edit-shape',
                'data-annotation-id': () => view().target.annotation?.id,
                style: () => boxStyle(view().hitBox),
                onpointerdown: handleEditPointerDown,
                onpointermove: handleEditPointerMove,
                onpointerup: handleEditPointerUp,
                onpointercancel: handleEditPointerCancel,
                ondblclick: handleEditDoubleClick,
                onkeydown: handleShapeKeyDown,
            },
            show(
                () => {
                    const { screen, hitBox } = view();
                    return screen.kind === 'polygon'
                        ? { points: screen.points, hitBox }
                        : null;
                },
                (outline) =>
                    svg(
                        'svg',
                        { class: 'tri-ae-edit-outline', 'aria-hidden': 'true' },
                        svg('polygon', {
                            points: () => {
                                const { points, hitBox } = outline();
                                return points
                                    .map(
                                        (point) =>
                                            `${point.x - hitBox.x},${point.y - hitBox.y}`,
                                    )
                                    .join(' ');
                            },
                        }),
                    ),
            ),
            // A point's one handle IS the shape, so it has no move button.
            show(
                () => (view().screen.kind !== 'point' ? view() : null),
                (shape) =>
                    h('button', {
                        type: 'button',
                        class: () =>
                            cx(
                                'tri-ae-edit-body',
                                shape().screen.kind === 'rect' &&
                                    'tri-ae-outlined',
                            ),
                        'data-testid': 'annotation-edit-body',
                        'aria-label': () => t('annotation_editor_handle_move'),
                        style: () => {
                            const { bounds, hitBox } = shape();
                            return boxStyle({
                                x: bounds.x - hitBox.x,
                                y: bounds.y - hitBox.y,
                                width: bounds.width,
                                height: bounds.height,
                            });
                        },
                    }),
            ),
            list(
                () => editHandles.get(),
                (handle) => handle.id,
                (handle) =>
                    h('button', {
                        type: 'button',
                        class: () =>
                            cx(
                                'tri-ae-edit-handle',
                                handle().id === POINT_HANDLE_ID &&
                                    'tri-ae-point',
                            ),
                        'data-testid': 'annotation-edit-handle',
                        'data-handle': () => handle().id,
                        'aria-label': () => handleLabel(handle().id),
                        style: () => {
                            const { x, y, id } = handle();
                            const { hitBox } = view();
                            const size =
                                id === POINT_HANDLE_ID
                                    ? `--tri-annotation-handle-size:${pointMarkerSize.get()}px;`
                                    : '';
                            return `left:${x - hitBox.x}px;top:${y - hitBox.y}px;${size}`;
                        },
                    }),
            ),
        ) as HTMLDivElement;
        editSurface = node;
        onCleanup(() => {
            if (editSurface === node) editSurface = undefined;
        });
        return node;
    }

    const root = h(
        'div',
        {
            class: () =>
                cx('tri-ae-drawing-surface', drawing.get() && 'tri-ae-drawing'),
            onpointerdown: handlePointerDown,
            onpointermove: handlePointerMove,
            onpointerup: handlePointerUp,
            onpointercancel: handlePointerCancel,
            ondblclick: handleDoubleClick,
        },
        // The ellipse preview is the box with its corners rounded away, which
        // IS the inscribed ellipse that will be persisted.
        show(
            () => previewRect.get(),
            (rect) =>
                h('div', {
                    class: () =>
                        cx(
                            'tri-ae-draft',
                            draft.get()?.tool === 'ellipse' && 'tri-ae-ellipse',
                        ),
                    'data-testid': 'annotation-draft',
                    style: () => boxStyle(rect()),
                }),
        ),
        // Without the edge to the pointer the reader cannot see where the next
        // vertex would land.
        show(
            () => polygonPreview.get(),
            (preview) =>
                svg(
                    'svg',
                    {
                        class: 'tri-ae-polygon-draft',
                        'data-testid': 'annotation-polygon-draft',
                    },
                    svg('polyline', {
                        points: () => {
                            const { points, cursor } = preview();
                            return [...points, ...(cursor ? [cursor] : [])]
                                .map((point) => `${point.x},${point.y}`)
                                .join(' ');
                        },
                    }),
                    list(
                        () => preview().points,
                        (_vertex, index) => index,
                        (vertex) =>
                            svg('circle', {
                                cx: () => vertex().x,
                                cy: () => vertex().y,
                                r: 4,
                            }),
                    ),
                ),
        ),
        show(() => editView.get(), editShapeView),
    );

    onCleanup(
        observePointDiameter(root, (diameter) => pointMarkerSize.set(diameter)),
    );

    return root;
}

export const DRAWING_LAYER_CLASS = 'tri-annotation-drawing-layer';

export const DRAWING_LAYER_NAME = 'drawing';

export function registerDrawingLayer(
    context: PluginContext,
    surface: {
        session: DrawingSession;
        store: AnnotationStore;
        viewerState: MirroredViewerState;
        t: TFn;
    },
): () => void {
    return context.viewerState.registerOverlayLayer({
        id: `${context.surface.id}:${DRAWING_LAYER_NAME}`,
        mount: (container: HTMLElement) => {
            container.classList.add(DRAWING_LAYER_CLASS);
            const unmount = mountView(container, () => DrawingLayer(surface));
            return () => {
                unmount();
                container.classList.remove(DRAWING_LAYER_CLASS);
            };
        },
    });
}
