import { afterEach, expect, it, vi } from 'vitest';

import type { ViewerState } from '../state/viewer';
import { installViewerSurface } from '../test/utils/mockViewerSurface';
import {
    mountViewer,
    reactiveProps,
    unmountViewer,
} from '../test/utils/mountTestView';
import { Viewer } from '../views/Viewer';

const SERVICE = 'https://library.org/iiif/page-1';
const CANVAS = 'https://library.org/canvas/1';
const manifest = {
    '@context': 'http://iiif.io/api/presentation/3/context.json',
    id: 'https://library.org/manifest.json',
    type: 'Manifest',
    label: { en: ['Restricted'] },
    items: [
        {
            id: CANVAS,
            type: 'Canvas',
            width: 4096,
            height: 4096,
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
                                id: `${SERVICE}/full/max/0/default.jpg`,
                                type: 'Image',
                                width: 4096,
                                height: 4096,
                                service: [
                                    {
                                        id: SERVICE,
                                        type: 'ImageService3',
                                        profile: 'level2',
                                    },
                                ],
                            },
                        },
                    ],
                },
            ],
        },
    ],
};

let cleanup: (() => void) | undefined;

afterEach(() => {
    cleanup?.();
    vi.unstubAllGlobals();
});

it('opens a refused image once a plugin supplies a fetcher the server accepts', async () => {
    const direct = vi.fn(async (url: string) => ({
        ok: url === manifest.id,
        status: url === manifest.id ? 200 : 401,
        json: async () => manifest,
    }));
    vi.stubGlobal('fetch', direct);
    vi.stubGlobal('createImageBitmap', async () => ({
        width: 512,
        height: 512,
        close() {},
    }));
    const surface = installViewerSurface({ width: 800, height: 600 });
    const target = document.createElement('div');
    document.body.appendChild(target);
    const props = reactiveProps({
        manifestId: manifest.id,
        manifestJson: manifest,
        viewerState: undefined as ViewerState | undefined,
    });
    const app = mountViewer(Viewer, { target, props });
    cleanup = () => {
        void unmountViewer(app);
        target.remove();
        surface.restore();
    };
    const viewer = props.viewerState!;
    await vi.waitFor(() =>
        expect(viewer.tileSourceError).toEqual({ type: 'auth' }),
    );
    direct.mockClear();

    const asked: string[] = [];
    viewer.setImageFetch(async (url) => {
        asked.push(url);
        return url.endsWith('/info.json')
            ? Response.json({
                  '@context': 'http://iiif.io/api/image/3/context.json',
                  id: SERVICE,
                  type: 'ImageService3',
                  protocol: 'http://iiif.io/api/image',
                  profile: 'level2',
                  width: 4096,
                  height: 4096,
                  tiles: [{ width: 512, scaleFactors: [1, 2, 4, 8] }],
              })
            : new Response('tile');
    });

    await vi.waitFor(() => expect(asked.length).toBeGreaterThan(1));
    expect(asked[0]).toBe(`${SERVICE}/info.json`);
    expect(asked[1]).toMatch(/default\.jpg$/);
    expect(viewer.tileSourceError).toBeNull();
    expect(
        direct.mock.calls.filter(([url]) => url.startsWith(SERVICE)),
    ).toEqual([]);
});
