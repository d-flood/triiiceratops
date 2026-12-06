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
import type { ViewerState } from '../state/viewer.svelte';
import {
    defineRealViewerElement,
    installInertAnimations,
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
        installInertAnimations();
        defineRealViewerElement();
    });

    beforeEach(() => {
        target = document.createElement('div');
        document.body.appendChild(target);
    });

    afterEach(() => {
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
});
