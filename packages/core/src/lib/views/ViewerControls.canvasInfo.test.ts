import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ViewerControls } from './ViewerControls';
import { flushSync, mountTestView } from '../test/utils/mountTestView';
import { manifestsState } from '../state/manifests';
import { ViewerState } from '../state/viewer';

const MANIFEST_ID = 'http://example.org/manifest/canvas-info';

const manifest = {
    '@context': 'http://iiif.io/api/presentation/3/context.json',
    id: MANIFEST_ID,
    type: 'Manifest',
    label: { en: ['One canvas'] },
    items: [
        {
            id: 'http://example.org/canvas/1',
            type: 'Canvas',
            label: { en: ['Folio 1'] },
            summary: { en: ['A described folio.'] },
            width: 100,
            height: 100,
            items: [],
        },
    ],
};

describe('ViewerControls canvas info without canvas nav', () => {
    let unmount: (() => void) | null = null;

    beforeEach(() => {
        vi.stubGlobal(
            'ResizeObserver',
            class {
                observe() {}
                disconnect() {}
            },
        );
    });

    afterEach(() => {
        unmount?.();
        unmount = null;
        manifestsState.clearManifest(MANIFEST_ID);
        document.body.innerHTML = '';
        vi.unstubAllGlobals();
    });

    it('sits in a button row with its tooltip pinned to the bar end', async () => {
        const vs = new ViewerState();
        await vs.setManifestData(MANIFEST_ID, structuredClone(manifest));
        unmount = mountTestView(document.body, vs, () => ViewerControls());
        flushSync();

        const trigger = document.querySelector('.canvas-info-wrap .trigger');
        expect(trigger).not.toBeNull();
        expect(trigger!.classList.contains('tt-edge-end')).toBe(true);
        expect(trigger!.closest('.btn-row')).not.toBeNull();
    });
});
