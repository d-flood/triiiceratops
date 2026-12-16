import type { ViewerState } from 'triiiceratops';
import { computed, effect, onCleanup, signal, untrack } from 'triiiceratops/ui';

import type { W3CAnnotation } from './adapters/types';
import { AnnotationEditorPanel } from './AnnotationEditorPanel';
import type { AnnotationStore } from './AnnotationStore';
import type { DrawingSession } from './drawingSession';
import type { TFn } from './i18n';
import { resolveTools } from './tools';
import type {
    AnnotationEditorConfig,
    AnnotationEditorRuntimeContext,
    DrawingTool,
} from './types';

type ControllerViewerState = Pick<
    ViewerState,
    'manifestId' | 'canvasId' | 'annotatableCanvasIds' | 'annotationEditBus'
>;

export interface AnnotationEditorControllerProps {
    config: AnnotationEditorConfig;
    viewerState: ControllerViewerState;
    store?: AnnotationStore;
    /** The arming state the drawing layer reads; absent in panel-only tests. */
    session?: DrawingSession;
    embedded?: boolean;
    t?: TFn;
}

export function AnnotationEditorController(
    props: AnnotationEditorControllerProps,
): Node {
    const { config, viewerState, store, session, embedded = false, t } = props;
    const resolvedTools = resolveTools(config);

    const isEditing = signal(config.ui?.startInCreateMode ?? false);
    const activeTool = signal<DrawingTool>(resolvedTools.defaultTool);
    const selectedAnnotation = signal<any>(null);
    const isHydratingSelection = signal(false);
    const showDeleteConfirm = signal(false);
    let pendingDeleteId: string | null = null;
    const contextVersion = signal(0);

    function getRuntimeContext(): AnnotationEditorRuntimeContext {
        return {
            manifestId: viewerState.manifestId ?? null,
            canvasId: viewerState.canvasId ?? null,
            isEditing: isEditing.get(),
            selectedAnnotation: selectedAnnotation.get(),
            user: config.user,
            hostContext: config.extension?.getContext?.() ?? null,
        };
    }

    /** `extension.prepareDraft` and the flat `prepareAnnotation` are one hook; the richer wins. */
    function prepareDraft(annotation: W3CAnnotation): W3CAnnotation {
        if (config.extension?.prepareDraft) {
            return config.extension.prepareDraft(
                annotation,
                untrack(getRuntimeContext),
            );
        }
        return config.prepareAnnotation
            ? config.prepareAnnotation(annotation)
            : annotation;
    }

    async function applyBeforeSave(
        annotation: W3CAnnotation,
    ): Promise<W3CAnnotation> {
        return config.extension?.beforeSave
            ? await config.extension.beforeSave(
                  annotation,
                  untrack(getRuntimeContext),
              )
            : annotation;
    }

    // Keyed on the id, so swapping in the hydrated copy is not a second selection.
    let notifiedSelectionId: string | null = null;
    effect(() => {
        const annotation = selectedAnnotation.get();
        const id = annotation?.id ?? null;
        if (id === notifiedSelectionId) return;
        notifiedSelectionId = id;
        untrack(() =>
            config.extension?.onSelectionChange?.(
                annotation,
                getRuntimeContext(),
            ),
        );
    });

    /** Opens an annotation, fetching its full body first when it loaded as a skeleton. */
    async function selectAnnotation(annotation: W3CAnnotation): Promise<void> {
        selectedAnnotation.set(annotation);
        if (!store?.hydrateSupported || !store.isSkeleton(annotation.id)) {
            return;
        }
        isHydratingSelection.set(true);
        try {
            const full = await store.hydrate(
                annotation.id,
                () => selectedAnnotation.peek()?.id === annotation.id,
            );
            if (full && selectedAnnotation.peek()?.id === annotation.id) {
                selectedAnnotation.set(full);
            }
        } finally {
            isHydratingSelection.set(false);
        }
    }

    // A claimed canvas is absent from `annotatableCanvasIds`: a shape drawn there
    // would persist and be displayed by nothing. Unknown counts as not annotatable.
    const canvasIsAnnotatable = computed(() => {
        const canvasId = viewerState.canvasId;
        if (!canvasId) return false;
        return (viewerState.annotatableCanvasIds ?? []).includes(canvasId);
    });

    const canCreateAnnotation = computed(() => {
        contextVersion.get();
        if (!canvasIsAnnotatable.get()) return false;
        const context = getRuntimeContext();
        if (config.extension?.canCreate) {
            return config.extension.canCreate(context);
        }
        return config.canCreateAnnotation ? config.canCreateAnnotation() : true;
    });

    // No reason of our own for an unannotatable canvas: the host's would misattribute it.
    const createDisabledReason = computed(() => {
        contextVersion.get();
        if (!canvasIsAnnotatable.get()) return null;
        const context = getRuntimeContext();
        if (config.extension?.getCreateDisabledReason) {
            return config.extension.getCreateDisabledReason(context);
        }
        return config.getCreateDisabledReason
            ? config.getCreateDisabledReason()
            : null;
    });

    onCleanup(
        config.extension?.subscribe?.(() => {
            contextVersion.set(contextVersion.peek() + 1);
        }) ?? (() => {}),
    );

    if (session) {
        session.onCreated = (annotation) => void selectAnnotation(annotation);
        session.prepareDraft = prepareDraft;
        session.beforeSave = applyBeforeSave;
        // Leaving create mode is the only disarm the panel agrees with.
        session.requestDisarm = () => isEditing.set(false);
        session.requestCancelEdit = () => selectedAnnotation.set(null);
        session.requestDelete = () => handleRequestDelete();
        onCleanup(() => {
            session.onCreated = null;
            session.prepareDraft = null;
            session.beforeSave = null;
            session.requestDisarm = null;
            session.requestCancelEdit = null;
            session.requestDelete = null;
        });
    }

    const bus = viewerState.annotationEditBus;
    if (bus) {
        const previousRequestEdit = bus.requestEdit;
        // The only way a tap on a shape reaches the plugin: core owns the tap,
        // this owns what it opens. `activeAnnotationId` is deliberately not read.
        bus.requestEdit = (annotationId) => {
            const annotation = store?.get(annotationId);
            // A search hit or manifest annotation has no adapter to save through.
            if (!annotation) return;
            if (session) session.focusOnEdit = true;
            void selectAnnotation(annotation);
        };
        onCleanup(() => {
            bus.requestEdit = previousRequestEdit ?? (() => {});
            bus.activeEditAnnotationId = null;
        });
    }

    effect(() => {
        if (!canCreateAnnotation.get() && isEditing.get()) isEditing.set(false);
    });

    // Create mode with a tool selected IS the armed state.
    effect(() => {
        if (session) {
            session.armedTool = isEditing.get() ? activeTool.get() : null;
        }
    });

    // Handles only in edit mode: in create mode a drag would draw a new shape.
    effect(() => {
        if (session) {
            const selected = selectedAnnotation.get();
            session.editingAnnotationId =
                !isEditing.get() && selected ? selected.id : null;
        }
    });

    function handleRequestDelete() {
        const selected = selectedAnnotation.peek();
        if (!selected) return;
        pendingDeleteId = selected.id;
        showDeleteConfirm.set(true);
    }

    async function handleSaveBodies(bodies: unknown[] | unknown) {
        const selected = selectedAnnotation.peek();
        if (!selected || !store || isHydratingSelection.peek()) return;
        // The store's copy: a reshape has already written new geometry.
        const current = store.get(selected.id) ?? selected;
        const ok = await store.persist(
            await applyBeforeSave({ ...current, body: bodies }),
        );
        // On failure the store rolled back and the error line explains.
        if (ok) selectedAnnotation.set(null);
    }

    async function handleConfirmDelete() {
        let ok = true;
        if (pendingDeleteId && store) ok = await store.delete(pendingDeleteId);
        showDeleteConfirm.set(false);
        pendingDeleteId = null;
        // On failure keep the selection so the reader can retry.
        if (ok) selectedAnnotation.set(null);
    }

    return AnnotationEditorPanel({
        get isEditing() {
            return isEditing.get();
        },
        get activeTool() {
            return activeTool.get();
        },
        get selectedAnnotation() {
            return selectedAnnotation.get();
        },
        get showDeleteConfirm() {
            return showDeleteConfirm.get();
        },
        get isHydratingSelection() {
            return isHydratingSelection.get();
        },
        get canCreateAnnotation() {
            return canCreateAnnotation.get();
        },
        get createDisabledReason() {
            return createDisabledReason.get();
        },
        get persistenceError() {
            return store?.panelError ?? null;
        },
        get canUndo() {
            return store?.canUndo ?? false;
        },
        get canRedo() {
            return store?.canRedo ?? false;
        },
        get runtimeContext() {
            return getRuntimeContext();
        },
        bodyEditor: config.bodyEditor ?? null,
        showModeToggle: config.ui?.showModeToggle ?? true,
        showUndoRedo: config.ui?.showUndoRedo ?? true,
        purposes: config.ui?.purposes,
        allowMultipleBodies: config.ui?.allowMultipleBodies ?? true,
        availableTools: resolvedTools.tools,
        embedded,
        t,
        onDismissError: () => store?.dismissError(),
        onUndo: () => void store?.undo(),
        onRedo: () => void store?.redo(),
        onToggleEditing: () => {
            if (!isEditing.peek() && !canCreateAnnotation.peek()) return;
            isEditing.set(!isEditing.peek());
        },
        onSetTool: (tool, fromKeyboard = false) => {
            activeTool.set(tool);
            // Whole canvas has no gesture: activating it creates the annotation.
            if (tool === 'wholeCanvas') {
                session?.createWholeCanvasAnnotation?.();
                return;
            }
            // A keyboard user has no cursor: place the tool's default shape.
            if (fromKeyboard) session?.placeDefaultShape?.(tool);
        },
        onSaveBodies: handleSaveBodies,
        onCancelSelection: () => selectedAnnotation.set(null),
        onRequestDelete: handleRequestDelete,
        onConfirmDelete: () => void handleConfirmDelete(),
        onCancelDelete: () => {
            // Cancel returns to editing the same annotation.
            showDeleteConfirm.set(false);
            pendingDeleteId = null;
        },
    });
}
