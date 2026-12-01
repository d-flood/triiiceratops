import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ViewerControlsTestHost from './ViewerControlsTestHost.svelte';
import { manifestsState } from '../state/manifests.svelte';
import { ViewerState } from '../state/viewer.svelte';

const MANIFEST = 'https://example.org/choices/manifest';
const CANVAS = `${MANIFEST}/canvas/1`;
const LAYERS = [0, 1, 2, 3, 4, 5].map((i) => `${MANIFEST}/layer/${i}`);

const manifestWith = (layers: string[]) => ({
    '@context': 'http://iiif.io/api/presentation/3/context.json',
    id: MANIFEST,
    type: 'Manifest',
    label: { en: ['Six layers'] },
    items: [
        {
            id: CANVAS,
            type: 'Canvas',
            width: 800,
            height: 1000,
            items: [
                {
                    id: `${CANVAS}/page`,
                    type: 'AnnotationPage',
                    items: [
                        {
                            id: `${CANVAS}/painting`,
                            type: 'Annotation',
                            motivation: 'painting',
                            target: CANVAS,
                            body: {
                                type: 'Choice',
                                items: layers.map((id, i) => ({
                                    id,
                                    type: 'Image',
                                    format: 'image/jpeg',
                                    label: { en: [`Layer ${i + 1}`] },
                                })),
                            },
                        },
                    ],
                },
            ],
        },
    ],
});
const manifest = manifestWith(LAYERS);

describe('ViewerControls choice select', () => {
    let mounted: ReturnType<typeof mount>;
    let state: ViewerState;
    const select = () => document.querySelector('select')!;

    beforeEach(async () => {
        vi.stubGlobal(
            'ResizeObserver',
            class {
                observe() {}
                disconnect() {}
            },
        );
        state = new ViewerState();
        await state.setManifestData(MANIFEST, manifest);
        mounted = mount(ViewerControlsTestHost, {
            target: document.body,
            props: { viewerState: state },
        });
        flushSync();
    });

    afterEach(async () => {
        await unmount(mounted);
        manifestsState.clearManifest(MANIFEST);
        document.body.innerHTML = '';
        vi.unstubAllGlobals();
    });

    it('shows the first alternative when none is selected', () => {
        expect(select().options).toHaveLength(LAYERS.length);
        expect(select().selectedIndex).toBe(0);
    });

    it('follows a selection made elsewhere', () => {
        state.selectChoice(CANVAS, LAYERS[2]);
        flushSync();
        expect(select().value).toBe(LAYERS[2]);
    });

    it('still follows the state after the reader has picked', () => {
        select().selectedIndex = 3;
        select().dispatchEvent(new Event('change', { bubbles: true }));
        flushSync();
        expect(state.getSelectedChoice(CANVAS)).toBe(LAYERS[3]);

        state.selectChoice(CANVAS, LAYERS[1]);
        flushSync();
        expect(select().selectedIndex).toBe(1);

        state.selectChoice(CANVAS, LAYERS[3]);
        flushSync();
        expect(select().selectedIndex).toBe(3);
    });

    it('re-selects when the options change under an unchanged selection', async () => {
        state.selectChoice(CANVAS, LAYERS[5]);
        await state.setManifestData(MANIFEST, manifestWith(LAYERS.slice(0, 5)));
        flushSync();
        await state.setManifestData(MANIFEST, manifest);
        flushSync();

        expect(state.getSelectedChoice(CANVAS)).toBe(LAYERS[5]);
        expect(select().value).toBe(LAYERS[5]);
    });
});
