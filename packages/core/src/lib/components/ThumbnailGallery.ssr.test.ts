// @vitest-environment node

import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';

import ThumbnailGallery from './ThumbnailGallery.svelte';
import { manifestsState } from '../state/manifests.svelte';
import { VIEWER_STATE_KEY, ViewerState } from '../state/viewer.svelte';

const MANIFEST = 'https://example.org/ssr/manifest';

describe('ThumbnailGallery on the server', () => {
    afterEach(() => manifestsState.clearManifest(MANIFEST));

    it('renders the first thumbnails of a long manifest, not all of them', async () => {
        const state = new ViewerState();
        await state.setManifestData(MANIFEST, {
            '@context': 'http://iiif.io/api/presentation/3/context.json',
            id: MANIFEST,
            type: 'Manifest',
            label: { en: ['Long'] },
            items: Array.from({ length: 1000 }, (_, index) => ({
                id: `${MANIFEST}/canvas/${index}`,
                type: 'Canvas',
                width: 800,
                height: 1000,
            })),
        });
        state.showThumbnailGallery = true;

        const { body } = render(ThumbnailGallery, {
            context: new Map([[VIEWER_STATE_KEY, state]]),
        });

        const items = body.match(/class="thumb-item/g) ?? [];
        expect(items.length).toBeGreaterThan(0);
        expect(items.length).toBeLessThan(20);
        expect(body).toContain(`data-id="${MANIFEST}/canvas/0"`);
    });
});
