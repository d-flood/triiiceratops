import { afterEach, describe, expect, it } from 'vitest';

import { manifestsState } from './manifests';
import { ViewerState } from './viewer';

const loaded: string[] = [];

function manifest(id: string, behavior?: string[]) {
    loaded.push(id);
    return {
        '@context': 'http://iiif.io/api/presentation/3/context.json',
        id,
        type: 'Manifest',
        label: { en: [id] },
        ...(behavior ? { behavior } : {}),
        items: [1, 2, 3].map((n) => ({
            id: `${id}/canvas/${n}`,
            type: 'Canvas',
            label: { en: [`${n}`] },
            width: 100,
            height: 100,
            items: [],
        })),
    };
}

afterEach(() => {
    for (const id of loaded.splice(0)) manifestsState.clearManifest(id);
});

describe('ViewerState config ownership', () => {
    it('loads a manifest under a frozen config', async () => {
        const vs = new ViewerState();
        vs.updateConfig(Object.freeze({ controls: 'unified' as const }));
        const doc = manifest('http://example.org/frozen');

        await vs.setManifestData(doc.id, doc);

        expect(vs.canvasId).toBe(`${doc.id}/canvas/1`);
    });

    it('never writes into the host config object', async () => {
        const vs = new ViewerState();
        const host = {};
        vs.updateConfig(host);
        const doc = manifest('http://example.org/untouched');

        await vs.setManifestData(doc.id, doc);
        vs.setViewingMode('paged');
        vs.togglePagedOffset();

        expect(host).toEqual({});
    });

    it('lets a later manifest pick its own viewing mode after the config is re-sent', async () => {
        const vs = new ViewerState();
        const host = {};
        vs.updateConfig(host);
        const a = manifest('http://example.org/first');
        await vs.setManifestData(a.id, a);

        vs.updateConfig({ ...host });
        const b = manifest('http://example.org/paged', ['paged']);
        await vs.setManifestData(b.id, b);

        expect(vs.viewingMode).toBe('paged');
    });

    it('applies an edited config object passed again', () => {
        const vs = new ViewerState();
        const host = { showZoomControls: true };
        vs.updateConfig(host);
        expect(vs.showZoomControls).toBe(true);

        host.showZoomControls = false;
        vs.updateConfig(host);

        expect(vs.showZoomControls).toBe(false);
    });

    it('returns the same nested config object on repeated reads', () => {
        const vs = new ViewerState();
        vs.updateConfig({ gallery: { size: 120 } });

        expect(vs.config.gallery).toBe(vs.config.gallery);
    });
});
