import {
    h,
    list,
    show,
    signal,
    uiButton,
    uiNativeSelect,
    uiTextInput,
    type Signal,
} from 'triiiceratops/ui';

import { defaultT, type TFn } from './i18n';
import { glyph } from './icons';
import type { AnnotationBodyEditorApi, W3CAnnotationBody } from './types';
import { W3C_PURPOSES } from './types';

export interface DefaultBodyEditorProps {
    api: AnnotationBodyEditorApi;
    embedded?: boolean;
    purposes?: readonly string[];
    allowMultipleBodies?: boolean;
    t?: TFn;
}

type EditableDraft = {
    opaque: false;
    body: W3CAnnotationBody;
    purpose: Signal<string | undefined>;
    value: Signal<string>;
};
type OpaqueDraft = { opaque: true; body: unknown };
type BodyDraft = EditableDraft | OpaqueDraft;

function isEditableBody(body: unknown): body is W3CAnnotationBody {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
    const { type, value } = body as Record<string, unknown>;
    return (
        (type === undefined || type === 'TextualBody') &&
        (value === undefined || typeof value === 'string')
    );
}

function cloneBody<T>(body: T): T {
    return body && typeof body === 'object'
        ? ({ ...(body as Record<string, unknown>) } as T)
        : body;
}

/**
 * The built-in `{purpose, value}` editor. Edits a local draft; nothing reaches
 * `api.bodies` until Save, and the panel recreates it when the selection changes.
 */
export function DefaultBodyEditor(props: DefaultBodyEditorProps): Node {
    const {
        api,
        embedded = false,
        purposes = W3C_PURPOSES,
        allowMultipleBodies = true,
        t = defaultT,
    } = props;

    const editable = (body: W3CAnnotationBody): EditableDraft => ({
        opaque: false,
        body,
        purpose: signal(body.purpose),
        value: signal(body.value ?? ''),
    });
    const toDraft = (body: unknown): BodyDraft =>
        isEditableBody(body)
            ? editable(cloneBody(body))
            : { opaque: true, body: cloneBody(body) };
    const emptyDraft = () =>
        editable({ purpose: purposes[0] ?? 'commenting', value: '' });

    const initial = api.bodies.map(toDraft);
    const drafts = signal<BodyDraft[]>(
        !allowMultipleBodies && initial.length === 0 ? [emptyDraft()] : initial,
    );

    async function save() {
        const valid = drafts.peek().flatMap((draft) => {
            if (draft.opaque) return [draft.body];
            const value = draft.value.peek();
            const purpose = draft.purpose.peek();
            return value.trim()
                ? [{ ...draft.body, ...(purpose ? { purpose } : {}), value }]
                : [];
        });
        await api.save(valid.length === 1 ? valid[0] : valid);
    }

    const textInput = (
        draft: EditableDraft,
        type: string,
        placeholder: string,
    ) =>
        uiTextInput({
            class: 'tri-ae-body-input',
            type,
            size: 'xs',
            placeholder: () => t(placeholder),
            disabled: api.isHydrating,
            value: () => draft.value.get(),
            onInput: (value) => draft.value.set(value),
        });

    const editableRow = (draft: EditableDraft) => [
        h(
            'div',
            'tri-ae-body-row',
            uiNativeSelect({
                class: 'tri-ae-body-purpose',
                size: 'xs',
                'aria-label': () => t('annotation_editor_body_purpose'),
                value: () => draft.purpose.get() ?? purposes[0] ?? '',
                options: () =>
                    purposes.map((purpose) => ({
                        value: purpose,
                        label: purpose,
                    })),
                onchange: (event: Event) =>
                    draft.purpose.set(
                        (event.currentTarget as HTMLSelectElement).value,
                    ),
            }),
            uiButton(
                {
                    class: 'tri-ae-body-remove',
                    size: 'xs',
                    ghost: true,
                    circle: true,
                    'aria-label': () => t('annotation_editor_body_remove'),
                    onclick: () =>
                        drafts.set(drafts.peek().filter((d) => d !== draft)),
                },
                glyph('X', 14),
            ),
        ),
        show(
            () => draft.purpose.get() === 'tagging',
            () => textInput(draft, 'text', 'annotation_editor_tag_placeholder'),
            () =>
                show(
                    () => draft.purpose.get() === 'linking',
                    () =>
                        textInput(
                            draft,
                            'url',
                            'annotation_editor_link_placeholder',
                        ),
                    () =>
                        h('textarea', {
                            class: 'tri-ae-body-textarea',
                            rows: 2,
                            placeholder: () =>
                                t('annotation_editor_text_placeholder'),
                            disabled: api.isHydrating,
                            value: draft.value.peek(),
                            oninput: (event: Event) =>
                                draft.value.set(
                                    (event.currentTarget as HTMLTextAreaElement)
                                        .value,
                                ),
                        }),
                ),
        ),
    ];

    const opaqueRow = (draft: OpaqueDraft) =>
        h(
            'div',
            'tri-ae-unknown-body',
            h('p', 'tri-ae-unknown-body-note', () =>
                t('annotation_editor_unknown_body_note'),
            ),
            h(
                'code',
                'tri-ae-unknown-body-preview',
                JSON.stringify(draft.body, null, 2),
            ),
        );

    const fragment = document.createDocumentFragment();
    fragment.append(
        h(
            'div',
            embedded ? 'tri-ae-bodies' : 'tri-ae-bodies tri-ae-bodies-scroll',
            list(
                () => drafts.get(),
                (draft) => draft,
                (draft) => {
                    const current = draft();
                    return h(
                        'div',
                        'tri-ae-card tri-ae-body-card',
                        current.opaque
                            ? opaqueRow(current)
                            : editableRow(current),
                    );
                },
            ),
        ),
    );
    if (allowMultipleBodies) {
        fragment.append(
            uiButton(
                {
                    class: 'tri-ae-add-content',
                    size: 'xs',
                    ghost: true,
                    disabled: api.isHydrating,
                    onclick: () => drafts.set([...drafts.peek(), emptyDraft()]),
                },
                glyph('Plus', 14),
                () => t('annotation_editor_add_content'),
            ),
        );
    }
    fragment.append(
        h(
            'div',
            'tri-ae-save-row',
            uiButton(
                {
                    class: 'tri-ae-save-btn',
                    size: 'sm',
                    variant: 'primary',
                    disabled: api.isHydrating,
                    onclick: () => void save(),
                },
                glyph('Check', 16),
                () => t('annotation_editor_save'),
            ),
        ),
    );
    return fragment;
}
