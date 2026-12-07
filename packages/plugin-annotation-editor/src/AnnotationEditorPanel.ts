import {
    computed,
    effect,
    h,
    list,
    mountView,
    show,
    uiButton,
    untrack,
} from 'triiiceratops/ui';

import { DefaultBodyEditor } from './DefaultBodyEditor';
import { defaultT, type TFn } from './i18n';
import { glyph, type GlyphName } from './icons';
import { ALL_TOOLS } from './tools';
import type {
    AnnotationBodyEditor,
    AnnotationBodyEditorApi,
    AnnotationEditorRuntimeContext,
    AnnotationPersistenceOp,
    DrawingTool,
} from './types';

export interface AnnotationEditorPanelProps {
    isEditing: boolean;
    activeTool: DrawingTool;
    selectedAnnotation: any;
    showDeleteConfirm: boolean;
    isHydratingSelection: boolean;
    canCreateAnnotation: boolean;
    createDisabledReason: string | null;
    persistenceError: {
        op: AnnotationPersistenceOp;
        annotationId?: string;
    } | null;
    bodyEditor: AnnotationBodyEditor | null;
    showModeToggle?: boolean;
    showUndoRedo?: boolean;
    purposes?: readonly string[];
    allowMultipleBodies?: boolean;
    runtimeContext: AnnotationEditorRuntimeContext;
    onDismissError: () => void;
    canUndo: boolean;
    canRedo: boolean;
    onUndo: () => void;
    onRedo: () => void;
    availableTools?: DrawingTool[];
    onToggleEditing: () => void;
    onSetTool: (tool: DrawingTool, fromKeyboard?: boolean) => void;
    onSaveBodies: (bodies: unknown[] | unknown) => void | Promise<void>;
    onCancelSelection: () => void;
    onRequestDelete: () => void;
    onConfirmDelete: () => void;
    onCancelDelete: () => void;
    embedded?: boolean;
    t?: TFn;
}

const TOOL_ICONS: Record<DrawingTool, GlyphName> = {
    rectangle: 'Rectangle',
    ellipse: 'Ellipse',
    polygon: 'Polygon',
    point: 'Target',
    wholeCanvas: 'WholeCanvas',
};

/** The one gesture each tool answers to. */
const TOOL_INSTRUCTIONS: Record<DrawingTool, string> = {
    rectangle: 'annotation_editor_instruction_rectangle',
    ellipse: 'annotation_editor_instruction_ellipse',
    polygon: 'annotation_editor_instruction_polygon',
    point: 'annotation_editor_instruction_point',
    wholeCanvas: 'annotation_editor_instruction_whole_canvas',
};

const TOOL_LABELS: Record<DrawingTool, string> = {
    rectangle: 'annotation_tool_rectangle',
    ellipse: 'annotation_tool_ellipse',
    polygon: 'annotation_tool_polygon',
    point: 'annotation_tool_point',
    wholeCanvas: 'annotation_tool_whole_canvas',
};

const KEYS = [
    'annotation_editor_keys_create',
    'annotation_editor_keys_nudge',
    'annotation_editor_keys_nudge_large',
    'annotation_editor_keys_tab',
    'annotation_editor_keys_commit',
    'annotation_editor_keys_delete',
    'annotation_editor_keys_vertex',
];

const ERROR_MESSAGES: Record<AnnotationPersistenceOp, string> = {
    load: 'annotation_editor_error_load',
    create: 'annotation_editor_error_create',
    update: 'annotation_editor_error_update',
    delete: 'annotation_editor_error_delete',
    hydrate: 'annotation_editor_error_hydrate',
};

function normalizeBodies(annotation: any): unknown[] {
    const body = annotation?.body;
    if (Array.isArray(body)) return body;
    return body !== undefined && body !== null ? [body] : [];
}

/** Mounts whichever body editor applies into `host` and returns its cleanup. */
function mountBodyEditor(
    host: HTMLElement,
    editor: AnnotationBodyEditor | null,
    api: AnnotationBodyEditorApi,
    defaults: {
        embedded: boolean;
        purposes?: readonly string[];
        allowMultipleBodies: boolean;
        t: TFn;
    },
): () => void {
    if (!editor) {
        return mountView(host, () => DefaultBodyEditor({ api, ...defaults }));
    }
    const container = h('div', 'tri-ae-custom-body-editor');
    host.append(container);
    if ('render' in editor) {
        const cleanup = editor.render(container, api);
        return () => {
            cleanup?.();
            container.remove();
        };
    }
    // A host's Svelte component mounts with the host's own Svelte runtime.
    let unmount: (() => void) | null = null;
    let disposed = false;
    void import('svelte').then(({ mount, unmount: svelteUnmount }) => {
        if (disposed) return;
        const instance = mount(editor.component, {
            target: container,
            props: { api },
        });
        unmount = () => void svelteUnmount(instance);
    });
    return () => {
        disposed = true;
        unmount?.();
        container.remove();
    };
}

export function AnnotationEditorPanel(props: AnnotationEditorPanelProps): Node {
    const t = props.t ?? defaultT;
    const embedded = props.embedded ?? false;

    const errorLine = (error: () => { op: AnnotationPersistenceOp }) =>
        h(
            'div',
            { class: 'tri-ae-error-line', role: 'alert' },
            h('span', 'tri-ae-error-icon', glyph('Warning', 16)),
            h('span', 'tri-ae-error-text', () =>
                t(ERROR_MESSAGES[error().op] ?? ERROR_MESSAGES.update),
            ),
            uiButton(
                {
                    class: 'tri-ae-error-dismiss',
                    size: 'xs',
                    ghost: true,
                    circle: true,
                    'aria-label': () => t('annotation_editor_error_dismiss'),
                    onclick: () => props.onDismissError(),
                },
                glyph('X', 14),
            ),
        );

    const modeSection = h(
        'div',
        'tri-ae-mode-section',
        (props.showModeToggle ?? true) &&
            h(
                'div',
                'tri-ae-join tri-ae-mode-toggle',
                uiButton(
                    {
                        class: 'tri-ae-join-item',
                        size: 'sm',
                        variant: () =>
                            props.isEditing ? 'default' : 'primary',
                        onclick: () =>
                            props.isEditing && props.onToggleEditing(),
                    },
                    () => t('annotation_editor_edit_mode'),
                ),
                uiButton(
                    {
                        class: 'tri-ae-join-item',
                        size: 'sm',
                        variant: () =>
                            props.isEditing ? 'primary' : 'default',
                        disabled: () => !props.canCreateAnnotation,
                        onclick: () =>
                            !props.isEditing && props.onToggleEditing(),
                    },
                    () => t('annotation_editor_create_mode'),
                ),
            ),
        h('p', 'tri-ae-mode-instruction', () =>
            props.isEditing
                ? t(
                      TOOL_INSTRUCTIONS[props.activeTool] ??
                          TOOL_INSTRUCTIONS.rectangle,
                  )
                : t('annotation_editor_instruction_edit'),
        ),
        show(
            () => !props.canCreateAnnotation && props.createDisabledReason,
            (reason) => h('p', 'tri-ae-mode-disabled-reason', reason),
        ),
    );

    const undoRedo = () =>
        h(
            'div',
            'tri-ae-undo-redo',
            uiButton(
                {
                    class: 'tri-ae-undo-redo-btn',
                    size: 'sm',
                    outline: true,
                    disabled: () => !props.canUndo,
                    onclick: () => props.onUndo(),
                },
                glyph('ArrowCounterClockwise', 16),
                () => t('annotation_editor_undo'),
            ),
            uiButton(
                {
                    class: 'tri-ae-undo-redo-btn',
                    size: 'sm',
                    outline: true,
                    disabled: () => !props.canRedo,
                    onclick: () => props.onRedo(),
                },
                glyph('ArrowClockwise', 16),
                () => t('annotation_editor_redo'),
            ),
        );

    const toolSection = () =>
        h(
            'div',
            'tri-ae-tool-section',
            h('p', 'tri-ae-tool-label', () =>
                t('annotation_editor_tool_label'),
            ),
            h(
                'div',
                'tri-ae-join',
                list(
                    () => props.availableTools ?? ALL_TOOLS,
                    (tool) => tool,
                    (tool) => {
                        const name = () =>
                            t(TOOL_LABELS[tool()] ?? TOOL_LABELS.rectangle);
                        return h(
                            'span',
                            {
                                class: 'tooltip tri-ae-join-item tri-ae-tool-tip',
                                'data-tip': name,
                            },
                            uiButton(
                                {
                                    size: 'sm',
                                    variant: () =>
                                        props.activeTool === tool()
                                            ? 'primary'
                                            : 'default',
                                    'aria-label': name,
                                    // A keyboard-raised click has `detail` 0:
                                    // keyboard users get a placed default shape.
                                    onclick: (event: MouseEvent) =>
                                        props.onSetTool(
                                            tool(),
                                            event.detail === 0,
                                        ),
                                },
                                glyph(TOOL_ICONS[tool()] ?? 'Rectangle', 18),
                            ),
                        );
                    },
                ),
            ),
        );

    const keys = h(
        'details',
        'tri-ae-keys',
        h('summary', 'tri-ae-keys-summary', () =>
            t('annotation_editor_keys_title'),
        ),
        h(
            'ul',
            'tri-ae-keys-list',
            KEYS.map((key) => h('li', null, () => t(key))),
        ),
    );

    const editorCard = () => {
        const host = h('div', 'tri-ae-body-editor-host');
        // One api object per selected annotation, updated in place so a render
        // editor holding it sees hydration land.
        let api: AnnotationBodyEditorApi | null = null;
        const selection = computed(() => ({
            annotation: props.selectedAnnotation,
            isHydrating: props.isHydratingSelection,
        }));
        effect(() => {
            const context = props.runtimeContext;
            if (api) api.context = context;
        });
        effect(() => {
            const { annotation, isHydrating } = selection.get();
            const editor = props.bodyEditor;
            if (!annotation) return;
            return untrack(() => {
                const bodies = normalizeBodies(annotation);
                if (!api || api.annotation.id !== annotation.id) {
                    api = {
                        annotation,
                        bodies,
                        context: props.runtimeContext,
                        isHydrating,
                        save: async (toSave) => {
                            await props.onSaveBodies(toSave);
                        },
                        cancel: () => props.onCancelSelection(),
                        requestDelete: () => props.onRequestDelete(),
                    };
                } else {
                    Object.assign(api, { annotation, bodies, isHydrating });
                }
                return mountBodyEditor(host, editor, api, {
                    embedded,
                    purposes: props.purposes,
                    allowMultipleBodies: props.allowMultipleBodies ?? true,
                    t,
                });
            });
        });

        return h(
            'div',
            'tri-ae-card tri-ae-editor-card',
            h(
                'div',
                'tri-ae-editor-header',
                h('h3', 'tri-ae-editor-title', () =>
                    t('annotation_editor_edit_section'),
                ),
                h(
                    'div',
                    'tri-ae-editor-actions',
                    uiButton(
                        {
                            class: 'tri-ae-delete-btn',
                            size: 'sm',
                            ghost: true,
                            circle: true,
                            'aria-label': () =>
                                t('annotation_editor_delete_tooltip'),
                            onclick: () => props.onRequestDelete(),
                        },
                        glyph('Trash', 16),
                    ),
                ),
            ),
            host,
            show(
                () => props.isHydratingSelection,
                () =>
                    h('p', 'tri-ae-hydrating-note', () =>
                        t('annotation_editor_hydrating'),
                    ),
            ),
        );
    };

    // `showModal` puts the dialog in the top layer, above the drawing layer core
    // stacks over the panels, with an inert page and Escape for free.
    const deleteDialog = () => {
        const dialog = h(
            'dialog',
            {
                class: 'tri-ae-modal',
                oncancel: () => props.onCancelDelete(),
            },
            h(
                'div',
                'tri-ae-modal-box',
                h(
                    'h3',
                    'tri-ae-modal-title',
                    h(
                        'span',
                        'tri-ae-modal-warning-icon',
                        glyph('Warning', 24),
                    ),
                    () => t('annotation_editor_delete_title'),
                ),
                h('p', 'tri-ae-modal-message', () =>
                    t('annotation_editor_delete_message'),
                ),
                h(
                    'div',
                    'tri-ae-modal-action',
                    uiButton(
                        { ghost: true, onclick: () => props.onCancelDelete() },
                        () => t('annotation_editor_cancel'),
                    ),
                    uiButton(
                        {
                            variant: 'error',
                            onclick: () => props.onConfirmDelete(),
                        },
                        () => t('annotation_editor_delete'),
                    ),
                ),
            ),
            h(
                'form',
                { method: 'dialog', class: 'tri-ae-modal-backdrop' },
                h('button', { onclick: () => props.onCancelDelete() }, 'close'),
            ),
        );
        effect(() => untrack(() => dialog.showModal()));
        return dialog;
    };

    const fragment = document.createDocumentFragment();
    fragment.append(
        h(
            'div',
            {
                class: embedded
                    ? 'tri-ae-panel'
                    : 'tri-ae-panel tri-ae-floating',
                'data-panel-id': 'annotation-editor',
            },
            !embedded &&
                h(
                    'div',
                    'tri-ae-header',
                    h('h2', 'tri-ae-title', glyph('PencilSimple', 20), () =>
                        t('annotation_editor_title'),
                    ),
                ),
            h(
                'div',
                embedded ? 'tri-ae-content' : 'tri-ae-content tri-ae-scroll',
                show(() => props.persistenceError, errorLine),
                modeSection,
                (props.showUndoRedo ?? true) && undoRedo(),
                show(() => props.isEditing, toolSection),
                keys,
                show(() => props.selectedAnnotation, editorCard),
            ),
        ),
        show(() => props.showDeleteConfirm, deleteDialog),
    );
    return fragment;
}
