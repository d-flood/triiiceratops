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

const info = (id = SERVICE) =>
    Response.json({
        '@context': 'http://iiif.io/api/image/3/context.json',
        id,
        type: 'ImageService3',
        protocol: 'http://iiif.io/api/image',
        profile: 'level2',
        width: 4096,
        height: 4096,
        tiles: [{ width: 512, scaleFactors: [1, 2, 4, 8] }],
    });
const isInfo = (url: string) => url.endsWith('/info.json');
const refuse = async () => new Response(null, { status: 401 });

let cleanup: (() => void) | undefined;

afterEach(() => {
    cleanup?.();
    vi.unstubAllGlobals();
});

function openViewer(imageResponse: (url: string) => Promise<Response>) {
    const direct = vi.fn(async (url: string) =>
        url === manifest.id ? Response.json(manifest) : imageResponse(url),
    );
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
    return { viewer: props.viewerState!, direct, target };
}

/** A fetcher the server accepts, and the tile URLs it was asked for. */
function accepted(id?: string) {
    const tiles: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
        if (isInfo(url)) return info(id);
        tiles.push(url);
        return new Response('tile');
    });
    return { fetcher, tiles };
}

it('opens a refused image once a plugin supplies a fetcher the server accepts', async () => {
    const { viewer, direct } = openViewer(refuse);
    await vi.waitFor(() =>
        expect(viewer.tileSourceError).toEqual({ type: 'auth' }),
    );
    direct.mockClear();

    const { fetcher, tiles } = accepted();
    viewer.setImageFetch(fetcher);

    await vi.waitFor(() => expect(tiles.length).toBeGreaterThan(0));
    expect(fetcher.mock.calls[0][0]).toBe(`${SERVICE}/info.json`);
    expect(tiles[0]).toMatch(/default\.jpg$/);
    expect(viewer.tileSourceError).toBeNull();
    expect(
        direct.mock.calls.filter(([url]) => url.startsWith(SERVICE)),
    ).toEqual([]);
});

it('ignores a refusal that lands after its fetcher was replaced', async () => {
    let answer!: (response: Response) => void;
    const slow = vi.fn(
        () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    const { viewer } = openViewer(refuse);
    viewer.setImageFetch(slow);
    await vi.waitFor(() => expect(slow).toHaveBeenCalled());

    const { fetcher, tiles } = accepted();
    viewer.setImageFetch(fetcher);
    answer(await refuse());

    await vi.waitFor(() => expect(tiles.length).toBeGreaterThan(0));
    expect(viewer.tileSourceError).toBeNull();
});

it('retries an image that failed to load through a new fetcher', async () => {
    const { viewer } = openViewer(refuse);
    viewer.setImageFetch(async () => {
        throw new TypeError('blocked by CORS');
    });
    await vi.waitFor(() =>
        expect(viewer.tileSourceError).toMatchObject({ type: 'load' }),
    );

    const { fetcher, tiles } = accepted();
    viewer.setImageFetch(fetcher);

    await vi.waitFor(() => expect(tiles.length).toBeGreaterThan(0));
    expect(viewer.tileSourceError).toBeNull();
});

it('takes a renewed base URI from a new fetcher without remounting', async () => {
    const { viewer, target } = openViewer(refuse);
    const first = accepted('https://library.org/signed-1/page-1');
    viewer.setImageFetch(first.fetcher);
    await vi.waitFor(() => expect(first.tiles.length).toBeGreaterThan(0));
    const canvas = target.querySelector('canvas');
    expect(canvas).not.toBeNull();

    const second = accepted('https://library.org/signed-2/page-1');
    viewer.setImageFetch(second.fetcher);

    await vi.waitFor(() =>
        expect(second.tiles.some((url) => url.includes('/signed-2/'))).toBe(
            true,
        ),
    );
    expect(target.querySelector('canvas')).toBe(canvas);
});
