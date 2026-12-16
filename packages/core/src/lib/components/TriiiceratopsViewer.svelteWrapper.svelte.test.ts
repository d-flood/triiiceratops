import { flushSync, mount, unmount } from 'svelte';
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import TriiiceratopsViewer from './TriiiceratopsViewer.svelte';
import { manifestsState } from '../state/manifests';
import type { ViewerState } from '../state/viewer';
import * as registration from '../framework/registration';
import {
    defineRealViewerElement,
    settle,
    VIEWER_TAG,
} from '../test/utils/realViewerElement';

const MANIFEST_ID = 'https://example.org/iiif/svelte-wrapper/manifest';
const CANVAS_1 = `${MANIFEST_ID}/canvas/1`;
const CANVAS_2 = `${MANIFEST_ID}/canvas/2`;
const MANIFEST_JSON = {
    '@context': 'http://iiif.io/api/presentation/3/context.json',
    id: MANIFEST_ID,
    type: 'Manifest',
    label: { en: ['Wrapper test'] },
    items: [
        { id: CANVAS_1, type: 'Canvas', width: 800, height: 1000, items: [] },
        { id: CANVAS_2, type: 'Canvas', width: 800, height: 1000, items: [] },
    ],
};

describe('TriiiceratopsViewer thin Svelte 5 wrapper', () => {
    let target: HTMLElement;

    beforeAll(() => {
        defineRealViewerElement();
    });

    beforeEach(() => {
        target = document.createElement('div');
        document.body.appendChild(target);
    });

    afterEach(() => {
        manifestsState.clearManifest(MANIFEST_ID);
        target.remove();
        vi.restoreAllMocks();
    });

    it('renders <triiiceratops-viewer>, binds reactive viewerState, and forwards props', async () => {
        const props = $state<{
            manifestId: string;
            manifestJson: any;
            canvasId: string;
            theme: 'dark' | 'light';
            viewerState?: ViewerState;
        }>({
            manifestId: MANIFEST_ID,
            manifestJson: MANIFEST_JSON,
            canvasId: CANVAS_2,
            theme: 'dark',
            viewerState: undefined,
        });

        const observed: Array<string | null> = [];
        const stop = $effect.root(() => {
            $effect(() => {
                if (props.viewerState) {
                    observed.push(props.viewerState.canvasId);
                }
            });
        });

        const app = mount(TriiiceratopsViewer, { target, props });
        await settle();

        const el = target.querySelector(VIEWER_TAG);
        expect(el).not.toBeNull();
        expect(el!.getAttribute('theme')).toBe('dark');
        expect(el!.querySelector('template')).toBeNull();
        expect(props.viewerState).toBeDefined();
        expect(props.viewerState!.canvasId).toBe(CANVAS_2);

        props.viewerState!.setCanvas(CANVAS_1);
        await settle();
        flushSync();

        expect(props.viewerState!.canvasId).toBe(CANVAS_1);
        expect(observed).toContain(CANVAS_1);

        stop();
        await unmount(app);
        expect(props.viewerState).toBeUndefined();
    });

    it('defers automatic registration until permitted', async () => {
        const register = vi.spyOn(
            registration,
            'ensureViewerElementRegistered',
        );
        const props = $state({
            autoRegister: false,
            manifestJson: MANIFEST_JSON,
        });
        const app = mount(TriiiceratopsViewer, { target, props });
        flushSync();
        expect(register).not.toHaveBeenCalled();

        props.autoRegister = true;
        flushSync();
        expect(register).toHaveBeenCalledTimes(1);
        await settle();
        await unmount(app);
    });

    it('preloads the manifest only while a first-loaded element is pending', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: true, json: async () => MANIFEST_JSON })),
        );
        const preload = () =>
            document.head.querySelector(
                `link[rel="preload"][href="${MANIFEST_ID}"]`,
            );
        const props = $state<{ manifestId: string; viewerState?: ViewerState }>(
            { manifestId: MANIFEST_ID, viewerState: undefined },
        );

        vi.spyOn(customElements, 'get').mockReturnValueOnce(undefined);
        const first = mount(TriiiceratopsViewer, { target, props });
        flushSync();
        expect(preload()?.getAttribute('as')).toBe('fetch');
        expect(preload()?.getAttribute('crossorigin')).toBe('anonymous');
        await settle();
        expect(props.viewerState).toBeDefined();
        expect(preload()).toBeNull();
        await unmount(first);

        const again = mount(TriiiceratopsViewer, {
            target,
            props: { manifestId: MANIFEST_ID },
        });
        flushSync();
        expect(preload()).toBeNull();
        await unmount(again);
        vi.unstubAllGlobals();
    });

    it('binds the instance the element exposes, with fine-grained reactivity on every member', async () => {
        const props = $state<{
            manifestJson: any;
            viewerState?: ViewerState;
        }>({ manifestJson: MANIFEST_JSON, viewerState: undefined });

        const canvasReads: Array<string | null> = [];
        const pendingReads: Array<string | null> = [];
        const stop = $effect.root(() => {
            $effect(() => {
                if (props.viewerState)
                    canvasReads.push(props.viewerState.canvasId);
            });
            $effect(() => {
                if (props.viewerState)
                    pendingReads.push(props.viewerState.pendingSearchQuery);
            });
        });

        const app = mount(TriiiceratopsViewer, { target, props });
        await settle();
        const el = target.querySelector(VIEWER_TAG) as HTMLElement & {
            viewerState?: ViewerState;
        };
        expect(props.viewerState).toBe(el.viewerState);
        const canvasRuns = canvasReads.length;

        // A passive member never notifies subscribe(), yet its signal is tracked.
        props.viewerState!.pendingSearchQuery = 'later';
        await settle();
        flushSync();

        expect(pendingReads.at(-1)).toBe('later');
        expect(canvasReads.length).toBe(canvasRuns);

        stop();
        await unmount(app);
    });
});
