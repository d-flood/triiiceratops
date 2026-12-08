import { flushSync } from 'svelte';
import { expect, it } from 'vitest';

import { manifestsState, ViewerState } from './svelte';
import { settle } from './test/utils/realViewerElement';

const MANIFEST_ID = 'https://example.org/iiif/svelte-entry/manifest';

// No viewer is mounted in this file: the entry alone must bridge reactivity.
it('makes state created from its exports reactive in Svelte', async () => {
    const standalone = new ViewerState();
    const panelReads: boolean[] = [];
    const manifestReads: boolean[] = [];
    const stop = $effect.root(() => {
        $effect(() => {
            panelReads.push(standalone.showSearchPanel);
        });
        $effect(() => {
            manifestReads.push(
                !!manifestsState.getManifestEntry(MANIFEST_ID)?.json,
            );
        });
    });
    flushSync();

    standalone.showSearchPanel = !standalone.showSearchPanel;
    manifestsState.registerManifest(MANIFEST_ID, {
        id: MANIFEST_ID,
        type: 'Manifest',
        items: [],
    });
    await settle();
    flushSync();

    expect(panelReads).toEqual([false, true]);
    expect(manifestReads).toEqual([false, true]);
    stop();
    manifestsState.clearManifest(MANIFEST_ID);
});
