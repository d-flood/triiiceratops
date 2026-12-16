import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { compile } from 'svelte/compiler';
import {
    afterAll,
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { flushSync, mountView, signal } from 'triiiceratops/ui';

import { AnnotationEditorController } from './AnnotationEditorController';
import { AnnotationEditorPanel } from './AnnotationEditorPanel';
import { DefaultBodyEditor } from './DefaultBodyEditor';
import type { AnnotationBodyEditorApi, DrawingTool } from './types';

// Written inside the package so vite resolves the component's Svelte imports
// with the browser condition, as it does the panel's `import('svelte')`.
const GENERATED = join(import.meta.dirname, '../.vitest-generated');
afterAll(() => rmSync(GENERATED, { recursive: true, force: true }));

async function compileSvelte(source: string) {
    const { js } = compile(source, { generate: 'client', name: 'HostEditor' });
    mkdirSync(GENERATED, { recursive: true });
    const file = join(GENERATED, `host-editor-${Date.now()}.js`);
    writeFileSync(file, js.code);
    return (await import(/* @vite-ignore */ file)).default;
}

async function tick(): Promise<void> {
    await Promise.resolve();
    flushSync();
}

/** Props whose fields are signals, so assigning one re-renders the panel. */
function reactive<T extends Record<string, unknown>>(initial: T): T {
    const props = {} as T;
    for (const key of Object.keys(initial) as (keyof T)[]) {
        const value = signal(initial[key]);
        Object.defineProperty(props, key, {
            enumerable: true,
            get: () => value.get(),
            set: (next: T[keyof T]) => value.set(next),
        });
    }
    return props;
}

const runtimeContext = {
    manifestId: 'manifest-1',
    canvasId: 'canvas-1',
    isEditing: false,
    selectedAnnotation: null,
    hostContext: null,
};

function makeApi(overrides: Partial<AnnotationBodyEditorApi> = {}) {
    return {
        annotation: {
            id: 'anno-1',
            type: 'Annotation',
            body: [],
            target: { source: 'canvas-1' },
        },
        bodies: [],
        context: runtimeContext,
        isHydrating: false,
        save: vi.fn(async () => {}),
        cancel: vi.fn(),
        requestDelete: vi.fn(),
        ...overrides,
    } satisfies AnnotationBodyEditorApi;
}

function panelProps(overrides: Record<string, unknown> = {}) {
    return {
        isEditing: false,
        activeTool: 'rectangle' as const,
        selectedAnnotation: null as any,
        showDeleteConfirm: false,
        isHydratingSelection: false,
        canCreateAnnotation: true,
        createDisabledReason: null,
        persistenceError: null,
        bodyEditor: null,
        runtimeContext,
        onDismissError: vi.fn(),
        canUndo: false,
        canRedo: false,
        onUndo: vi.fn(),
        onRedo: vi.fn(),
        availableTools: ['rectangle', 'polygon', 'point'] as DrawingTool[],
        onToggleEditing: vi.fn(),
        onSetTool: vi.fn(),
        onSaveBodies: vi.fn(),
        onCancelSelection: vi.fn(),
        onRequestDelete: vi.fn(),
        onConfirmDelete: vi.fn(),
        onCancelDelete: vi.fn(),
        embedded: false,
        ...overrides,
    };
}

describe('DefaultBodyEditor', () => {
    let target: HTMLElement;

    beforeEach(() => {
        target = document.createElement('div');
        document.body.appendChild(target);
    });

    afterEach(() => {
        target.remove();
        vi.restoreAllMocks();
    });

    it('preserves unknown structured bodies when saving an edited sibling body', async () => {
        const structuredBody = {
            type: 'Dataset',
            value: { rows: [{ label: 'A' }] },
        };
        const save = vi.fn(async () => {});
        const api = makeApi({
            bodies: [
                structuredBody,
                {
                    type: 'TextualBody',
                    purpose: 'commenting',
                    value: 'draft note',
                },
            ],
            save,
        });

        const app = mountView(target, () => DefaultBodyEditor({ api }));
        await tick();

        expect(target.textContent).toContain('shown read-only');

        const textarea = target.querySelector('textarea');
        if (!textarea) throw new Error('expected textarea');
        textarea.value = 'edited note';
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        await tick();

        const saveButton = Array.from(target.querySelectorAll('button')).find(
            (button) => button.textContent?.includes('Save Changes'),
        );
        saveButton?.click();
        await tick();

        expect(save).toHaveBeenCalledWith([
            structuredBody,
            {
                type: 'TextualBody',
                purpose: 'commenting',
                value: 'edited note',
            },
        ]);

        app();
    });

    it('limits the built-in purpose choices to configured purposes', async () => {
        const api = makeApi({
            bodies: [
                {
                    type: 'TextualBody',
                    purpose: 'tagging',
                    value: 'tag one',
                },
            ],
        });

        const app = mountView(target, () =>
            DefaultBodyEditor({ api, purposes: ['tagging'] }),
        );
        await tick();

        const options = Array.from(target.querySelectorAll('option')).map(
            (option) => option.value,
        );
        expect(options).toEqual(['tagging']);

        app();
    });

    it('names the purpose select and the remove button of each body row', async () => {
        const api = makeApi({
            bodies: [
                { type: 'TextualBody', purpose: 'tagging', value: 'tag one' },
            ],
        });

        const app = mountView(target, () => DefaultBodyEditor({ api }));
        await tick();

        expect(
            target
                .querySelector('select.tri-ae-body-purpose')
                ?.getAttribute('aria-label'),
        ).toBe('Content purpose');
        expect(
            target
                .querySelector('button.tri-ae-body-remove')
                ?.getAttribute('aria-label'),
        ).toBe('Remove content');

        app();
    });

    it('renders the attributes it passes to the TextInput primitive', async () => {
        const api = makeApi({
            isHydrating: true,
            bodies: [
                { type: 'TextualBody', purpose: 'tagging', value: 'tag one' },
                {
                    type: 'TextualBody',
                    purpose: 'linking',
                    value: 'https://example.org',
                },
            ],
        });

        const app = mountView(target, () => DefaultBodyEditor({ api }));
        await tick();

        const [tag, link] = target.querySelectorAll<HTMLInputElement>(
            'input.tri-ae-body-input',
        );
        expect(tag!.type).toBe('text');
        expect(tag!.placeholder).toBe('Tag value...');
        expect(tag!.disabled).toBe(true);
        expect(tag!.value).toBe('tag one');
        expect(link!.type).toBe('url');
        expect(link!.placeholder).toBe('https://...');
        expect(link!.disabled).toBe(true);

        app();
    });

    it('hides the add-content action when multiple bodies are disabled without dropping existing bodies', async () => {
        const api = makeApi({
            bodies: [
                {
                    type: 'TextualBody',
                    purpose: 'commenting',
                    value: 'first',
                },
                {
                    type: 'TextualBody',
                    purpose: 'tagging',
                    value: 'second',
                },
            ],
        });

        const app = mountView(target, () =>
            DefaultBodyEditor({ api, allowMultipleBodies: false }),
        );
        await tick();

        expect(target.textContent).not.toContain('Add Content');
        const values = Array.from(
            target.querySelectorAll('textarea, input'),
        ).map(
            (input) => (input as HTMLInputElement | HTMLTextAreaElement).value,
        );
        expect(values).toContain('first');
        expect(values).toContain('second');

        app();
    });
});

describe('AnnotationEditorPanel body editor host', () => {
    let target: HTMLElement;

    beforeEach(() => {
        target = document.createElement('div');
        document.body.appendChild(target);
    });

    afterEach(() => {
        target.remove();
        vi.restoreAllMocks();
    });

    it("mounts a host's Svelte component with the host's runtime", async () => {
        const HostEditor = await compileSvelte(
            `<script>let { api } = $props();</script>
<p data-host-editor>{api.annotation.id}:{api.isHydrating}</p>
<button onclick={() => api.save(api.bodies[0])}>Save Changes</button>`,
        );
        const onSaveBodies = vi.fn(async () => {});
        const body = {
            type: 'TextualBody',
            purpose: 'commenting',
            value: 'component body',
        };
        const props = reactive(
            panelProps({
                selectedAnnotation: {
                    id: 'anno-1',
                    type: 'Annotation',
                    body,
                    target: { source: 'canvas-1' },
                },
                bodyEditor: { component: HostEditor },
                onSaveBodies,
            }),
        );

        const app = mountView(target, () => AnnotationEditorPanel(props));
        const echo = () =>
            target.querySelector('[data-host-editor]')?.textContent;
        await vi.waitFor(() => expect(echo()).toBe('anno-1:false'));

        props.isHydratingSelection = true;
        await vi.waitFor(() => expect(echo()).toBe('anno-1:true'));

        Array.from(target.querySelectorAll('button'))
            .find((button) => button.textContent?.includes('Save Changes'))
            ?.click();
        await tick();
        expect(onSaveBodies).toHaveBeenCalledWith(body);

        props.selectedAnnotation = null;
        await tick();
        expect(target.querySelector('[data-host-editor]')).toBeNull();

        app();
    });

    it('re-renders DOM body editors on hydration and cleans up on switch and deselect', async () => {
        const cleanups: string[] = [];
        const render = vi.fn(
            (container: HTMLElement, api: AnnotationBodyEditorApi) => {
                container.textContent = `${api.annotation.id}:${api.isHydrating}`;
                return () => cleanups.push(api.annotation.id);
            },
        );

        const props = reactive(
            panelProps({
                selectedAnnotation: {
                    id: 'anno-1',
                    type: 'Annotation',
                    body: { type: 'TextualBody', value: 'one' },
                    target: { source: 'canvas-1' },
                },
                bodyEditor: { render },
            }),
        );

        const app = mountView(target, () => AnnotationEditorPanel(props));
        await tick();

        expect(render).toHaveBeenCalledTimes(1);
        expect(render.mock.calls[0][1].annotation.id).toBe('anno-1');
        expect(target.textContent).toContain('anno-1:false');

        props.isHydratingSelection = true;
        await tick();

        expect(render).toHaveBeenCalledTimes(2);
        expect(render.mock.calls[1][1].annotation.id).toBe('anno-1');
        expect(render.mock.calls[1][1].isHydrating).toBe(true);
        expect(cleanups).toEqual(['anno-1']);

        props.selectedAnnotation = {
            id: 'anno-2',
            type: 'Annotation',
            body: { type: 'TextualBody', value: 'two' },
            target: { source: 'canvas-1' },
        };
        await tick();

        expect(render.mock.calls.at(-1)?.[1].annotation.id).toBe('anno-2');
        expect(cleanups).toContain('anno-1');

        props.selectedAnnotation = null;
        await tick();

        expect(cleanups.at(-1)).toBe('anno-2');

        app();
    });

    it('body editor api proxies save, cancel, and delete requests', async () => {
        let capturedApi: AnnotationBodyEditorApi | null = null;
        const onSaveBodies = vi.fn(async () => {});
        const onCancelSelection = vi.fn();
        const onRequestDelete = vi.fn();
        const structuredBody = {
            type: 'Dataset',
            value: { label: 'Complex body' },
        };

        const props = reactive(
            panelProps({
                selectedAnnotation: {
                    id: 'anno-1',
                    type: 'Annotation',
                    body: structuredBody,
                    target: { source: 'canvas-1' },
                },
                bodyEditor: {
                    render: (
                        _container: HTMLElement,
                        api: AnnotationBodyEditorApi,
                    ) => {
                        capturedApi = api;
                    },
                },
                onSaveBodies,
                onCancelSelection,
                onRequestDelete,
            }),
        );

        const app = mountView(target, () => AnnotationEditorPanel(props));
        await tick();

        expect(capturedApi).not.toBeNull();
        const api = capturedApi as unknown as AnnotationBodyEditorApi;
        expect(api.bodies).toEqual([structuredBody]);
        await api.save(structuredBody);
        api.cancel();
        api.requestDelete();

        expect(onSaveBodies).toHaveBeenCalledWith(structuredBody);
        expect(onCancelSelection).toHaveBeenCalledTimes(1);
        expect(onRequestDelete).toHaveBeenCalledTimes(1);

        app();
    });

    it('can hide the mode toggle and undo/redo chrome', async () => {
        const app = mountView(target, () =>
            AnnotationEditorPanel(
                panelProps({
                    showModeToggle: false,
                    showUndoRedo: false,
                }),
            ),
        );
        await tick();

        const buttonLabels = Array.from(target.querySelectorAll('button')).map(
            (button) => button.textContent?.trim(),
        );
        expect(buttonLabels).not.toContain('Edit');
        expect(buttonLabels).not.toContain('Create');
        expect(buttonLabels).not.toContain('Undo');
        expect(buttonLabels).not.toContain('Redo');

        app();
    });
});

describe('AnnotationEditorController UI config', () => {
    let target: HTMLElement;

    beforeEach(() => {
        target = document.createElement('div');
        document.body.appendChild(target);
    });

    afterEach(() => {
        target.remove();
        vi.restoreAllMocks();
    });

    it('starts in create mode when configured and creation is allowed', async () => {
        const app = mountView(target, () =>
            AnnotationEditorController({
                config: {
                    ui: {
                        showModeToggle: false,
                        startInCreateMode: true,
                    },
                },
                viewerState: {
                    manifestId: 'manifest-1',
                    canvasId: 'canvas-1',
                    annotatableCanvasIds: ['canvas-1'],
                    osdViewer: null,
                } as never,
            }),
        );
        await tick();

        expect(target.textContent).toContain('Drawing Tool');
        expect(target.textContent).not.toContain('Create');

        app();
    });

    it('falls back to edit mode when configured create mode is disabled', async () => {
        const app = mountView(target, () =>
            AnnotationEditorController({
                config: {
                    canCreateAnnotation: () => false,
                    ui: {
                        startInCreateMode: true,
                    },
                },
                viewerState: {
                    manifestId: 'manifest-1',
                    canvasId: 'canvas-1',
                    annotatableCanvasIds: ['canvas-1'],
                    osdViewer: null,
                } as never,
            }),
        );
        await tick();

        expect(target.textContent).toContain(
            'Click on an annotation to select and edit it',
        );
        expect(target.textContent).not.toContain('Drawing Tool');

        app();
    });

    it('re-evaluates creation gates when the extension invalidates host context', async () => {
        let allowed = false;
        const invalidators: Array<() => void> = [];
        const unsubscribe = vi.fn();

        const app = mountView(target, () =>
            AnnotationEditorController({
                config: {
                    extension: {
                        subscribe: (callback) => {
                            invalidators.push(callback);
                            return unsubscribe;
                        },
                        canCreate: () => allowed,
                        getCreateDisabledReason: () =>
                            allowed ? null : 'Host selection required',
                    },
                },
                viewerState: {
                    manifestId: 'manifest-1',
                    canvasId: 'canvas-1',
                    annotatableCanvasIds: ['canvas-1'],
                    osdViewer: null,
                    annotationEditBus: {
                        requestEdit: vi.fn(),
                        activeEditAnnotationId: null,
                    },
                } as never,
            }),
        );
        await tick();

        expect(target.textContent).toContain('Host selection required');

        allowed = true;
        invalidators[0]?.();
        await tick();

        expect(target.textContent).not.toContain('Host selection required');

        app();
        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
});

/**
 * The **canvas claim** edge. A canvas a media plugin has claimed — an
 * audiovisual canvas whose video the claimant renders — is absent from core's
 * `annotatableCanvasIds`, and every annotation surface scopes through that
 * list. Offering a drawing layer there would persist rectangles nothing then
 * displays, so the editor refuses creation for the same reason, and through the
 * same inactive state, as a host that refuses it: create mode unavailable, no
 * drawing tools, and no invented copy explaining either.
 */
describe('AnnotationEditorController canvas claim gate', () => {
    let target: HTMLElement;

    beforeEach(() => {
        target = document.createElement('div');
        document.body.appendChild(target);
    });

    afterEach(() => {
        target.remove();
        vi.restoreAllMocks();
    });

    function mountOn(annotatableCanvasIds: string[]) {
        return mountView(target, () =>
            AnnotationEditorController({
                config: {
                    ui: { startInCreateMode: true },
                },
                viewerState: {
                    manifestId: 'manifest-1',
                    canvasId: 'canvas-1',
                    annotatableCanvasIds,
                    osdViewer: null,
                } as never,
            }),
        );
    }

    it('offers the drawing tools on a canvas core is painting', async () => {
        const app = mountOn(['canvas-1']);
        await tick();

        expect(target.textContent).toContain('Drawing Tool');

        app();
    });

    it('offers no drawing layer and no tools on a claimed canvas', async () => {
        const app = mountOn(['canvas-2']);
        await tick();

        // The configured create mode fell back to edit mode, which is the
        // panel's existing "nothing to draw on" state — no tool section...
        expect(target.textContent).not.toContain('Drawing Tool');
        expect(target.textContent).toContain(
            'Click on an annotation to select and edit it',
        );

        // ...and the create-mode button is offered but inert, exactly as it is
        // when a host refuses creation.
        const createButton = [...target.querySelectorAll('button')].find(
            (button) => button.textContent?.includes('Create'),
        );
        expect(createButton?.disabled).toBe(true);

        app();
    });
});
