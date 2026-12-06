import { afterEach, describe, expect, it } from 'vitest';

import { computed, effectRoot, syncEffect } from '../reactive';
import { manifestsState } from './manifests.svelte';
import { ViewerState } from './viewer.svelte';

/**
 * A bulk change to `visibleAnnotationIds` must reach a reader of every id as
 * ONE invalidation. Clearing or seeding the set one id at a time invalidates
 * such a reader once per id, which is quadratic across a canvas's annotations.
 *
 * Runes file because the reader is an `$inspect`: it re-runs synchronously on
 * every write that reaches it, so it counts the invalidations a batched
 * `$effect` would merge into a single run.
 */

const MANIFEST_ID = 'http://example.org/manifest/annotation-visibility';
const CANVAS_1 = 'http://example.org/canvas/1';
const CANVAS_2 = 'http://example.org/canvas/2';
const COUNT = 2000;

const manifestIds = Array.from(
    { length: COUNT },
    (_, i) => `${CANVAS_1}/anno-${i}`,
);
const userIds = Array.from({ length: COUNT }, (_, i) => `user-${i}`);

function v2Canvas(id: string, resources: unknown[]) {
    return {
        '@id': id,
        '@type': 'sc:Canvas',
        label: id,
        height: 1000,
        width: 800,
        images: [
            {
                '@type': 'oa:Annotation',
                motivation: 'sc:painting',
                on: id,
                resource: { '@id': `${id}/image`, '@type': 'dctypes:Image' },
            },
        ],
        otherContent: [
            {
                '@id': `${id}/list`,
                '@type': 'sc:AnnotationList',
                resources,
            },
        ],
    };
}

const manifest = {
    '@context': 'http://iiif.io/api/presentation/2/context.json',
    '@id': MANIFEST_ID,
    '@type': 'sc:Manifest',
    label: 'Annotation visibility fixture',
    sequences: [
        {
            '@id': `${MANIFEST_ID}/sequence/normal`,
            '@type': 'sc:Sequence',
            canvases: [
                v2Canvas(
                    CANVAS_1,
                    manifestIds.map((id) => ({ '@id': id })),
                ),
                v2Canvas(CANVAS_2, []),
            ],
        },
    ],
};

const roots: Array<() => void> = [];

afterEach(() => {
    while (roots.length) roots.pop()?.();
    manifestsState.clearManifest(MANIFEST_ID);
});

/** Count invalidations of a reader that calls `has()` for every id. */
function countInvalidations(state: ViewerState, ids: string[]) {
    let updates = 0;
    const count = computed(
        () => ids.filter((id) => state.visibleAnnotationIds.has(id)).length,
    );
    const origNotify = count.n.bind(count);
    count.n = (dirty: boolean) => {
        updates += 1;
        origNotify(dirty);
        // Re-read immediately so subsequent writes invalidate again.
        count.get();
    };
    // Only an observed computed is notified.
    roots.push(effectRoot(() => syncEffect(() => void count.get())));

    return {
        get updates() {
            return updates;
        },
    };
}

describe('ViewerState bulk annotation visibility', () => {
    it('seeds and clears every id with one invalidation each', async () => {
        const state = new ViewerState();
        await state.setManifestData(MANIFEST_ID, manifest);
        const reader = countInvalidations(state, manifestIds);

        state.toggleAnnotations();
        expect(state.visibleAnnotationIds.size).toBe(COUNT);
        expect(reader.updates).toBe(1);

        state.setAllAnnotationsVisible(false);
        expect(state.visibleAnnotationIds.size).toBe(0);
        expect(reader.updates).toBe(2);

        state.setAllAnnotationsVisible(true);
        expect(state.visibleAnnotationIds.size).toBe(COUNT);
        expect(reader.updates).toBe(3);

        state.setCanvas(CANVAS_2);
        expect(state.visibleAnnotationIds.size).toBe(0);
        expect(reader.updates).toBe(4);
    });

    it('adds a batch of new user annotations with one invalidation', async () => {
        const state = new ViewerState();
        await state.setManifestData(MANIFEST_ID, manifest);
        state.setAnnotationVisible('touched', true);
        const reader = countInvalidations(state, userIds);

        state.setUserAnnotations(
            MANIFEST_ID,
            CANVAS_1,
            userIds.map((id) => ({ id })),
        );

        expect(userIds.every((id) => state.visibleAnnotationIds.has(id))).toBe(
            true,
        );
        expect(state.visibleAnnotationIds.has('touched')).toBe(true);
        expect(reader.updates).toBe(1);
    });
});
