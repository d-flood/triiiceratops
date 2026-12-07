/**
 * **Core's page placeholders, on a long continuous world.**
 *
 * Every box-tier canvas gets a translucent rect, but only where the reader can
 * see it: a 3,000-canvas manifest must not issue 3,000 fills a frame. Observed
 * through paint layers ordered either side of core's own (`order: -100`), so
 * the `fillRect` calls between them are exactly that layer's.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from '../test/utils/tick';

import { createCanvasRenderer } from './canvasRenderer';
import { effectRoot } from '../reactive';
import type { PaintCanvasPlacement, PaintFrame } from './paintLayers';
import { setRendererDevtools } from './rendererDevtools';
import type { ResidencyTier } from './types';
import { m } from '../state/i18n';
import { ViewerState } from '../state/viewer';
import { installViewerSurface } from '../test/utils/mockViewerSurface';

/**
 * 41 pages in one strip, each short along the flow: the fit on the middle page
 * leaves room for several more either side of it, all projecting under the box
 * threshold the viewer is configured with. Ids carry the direction because the
 * manifest cache is shared across viewers and keyed by id.
 */
function stripManifest(direction: string, width: number, height: number) {
    return {
        '@context': 'http://iiif.io/api/presentation/3/context.json',
        id: `https://example.org/${direction}/manifest.json`,
        type: 'Manifest',
        label: { en: ['Placeholders'] },
        items: Array.from({ length: 41 }, (_, index) => {
            const id = `https://example.org/${direction}/canvas/${index}`;
            return {
                id,
                type: 'Canvas',
                width,
                height,
                items: [
                    {
                        id: `${id}/page`,
                        type: 'AnnotationPage',
                        items: [
                            {
                                id: `${id}/painting`,
                                type: 'Annotation',
                                motivation: 'painting',
                                target: id,
                                body: {
                                    id: `${id}.jpg`,
                                    type: 'Image',
                                    format: 'image/jpeg',
                                    width,
                                    height,
                                },
                            },
                        ],
                    },
                ],
            };
        }),
    };
}

interface Strip {
    direction: ViewerState['viewingDirection'];
    width: number;
    height: number;
}

type Rect = Pick<PaintCanvasPlacement, 'x' | 'y' | 'width' | 'height'>;

interface PaintedFrame {
    frame: PaintFrame;
    tiers: Record<string, ResidencyTier>;
    fills: Rect[];
}

async function wait(ms: number) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, ms));
    await tick();
}

/** The frame's viewport in world space, from the matrix it was painted with. */
function worldView({ transform, width, height }: PaintFrame) {
    const { scale, offsetX, offsetY, dpr } = transform;
    return {
        left: -offsetX / scale,
        top: -offsetY / scale,
        right: (width * dpr - offsetX) / scale,
        bottom: (height * dpr - offsetY) / scale,
    };
}

function rectOf({ x, y, width, height }: Rect): Rect {
    return { x, y, width, height };
}

describe('page placeholders', () => {
    const mockFetch = vi.fn();
    let surface: ReturnType<typeof installViewerSurface>;
    let root: HTMLDivElement;
    let canvas: HTMLCanvasElement;
    let disposeRoot: (() => void) | null = null;
    let detach: (() => void) | undefined;
    let getTiers: () => Record<string, ResidencyTier>;

    beforeEach(() => {
        vi.stubGlobal('fetch', mockFetch);
        setRendererDevtools((_, internals) => {
            getTiers = internals.getTiers;
        });

        surface = installViewerSurface({ width: 800, height: 600 });
        root = document.createElement('div');
        canvas = document.createElement('canvas');
        root.appendChild(canvas);
        document.body.appendChild(root);
    });

    afterEach(() => {
        detach?.();
        detach = undefined;
        disposeRoot?.();
        disposeRoot = null;
        root.remove();
        surface.restore();
        setRendererDevtools(() => {});
        vi.restoreAllMocks();
    });

    async function mountRenderer({ direction, width, height }: Strip) {
        const manifest = stripManifest(direction, width, height);
        mockFetch.mockImplementation(async () => ({
            ok: true,
            json: async () => manifest,
        }));
        const viewerState = new ViewerState(manifest.id, manifest.items[20].id);
        viewerState.viewingMode = 'continuous';
        viewerState.viewingDirection = direction;
        viewerState.config = { renderer: { boxThreshold: 300 } };
        await wait(150);

        const painted: PaintedFrame[] = [];
        let fills: Rect[] = [];
        viewerState.registerPaintLayer({
            id: 'test:before-placeholders',
            order: -101,
            draw: (context) => {
                fills = [];
                context.fillRect = (x, y, width, height) => {
                    fills.push({ x, y, width, height });
                };
            },
        });
        viewerState.registerPaintLayer({
            id: 'test:after-placeholders',
            order: -99,
            draw: (_, frame) => {
                painted.push({ frame, tiers: { ...getTiers() }, fills });
                fills = [];
            },
        });

        let renderer!: ReturnType<typeof createCanvasRenderer>;
        disposeRoot = effectRoot(() => {
            renderer = createCanvasRenderer({
                viewerState,
                messages: m,
                getRefitSignal: () => `0|${viewerState.canvasId}|0|`,
            });
            detach = renderer.mount(root, canvas);
        });

        renderer.refitForCurrentWorld();
        await quiet(painted);
        return painted;
    }

    /** Wait until no frame has been painted for a while. */
    async function quiet(painted: unknown[]) {
        let seen = -1;
        for (let poll = 0; poll < 100 && painted.length !== seen; poll += 1) {
            seen = painted.length;
            await wait(100);
        }
    }

    it.each<Strip>([
        { direction: 'left-to-right', width: 100, height: 1000 },
        { direction: 'top-to-bottom', width: 1000, height: 100 },
    ])(
        'fills every box-tier canvas on screen in a $direction strip, edges included, and none off it',
        async (strip) => {
            const painted = await mountRenderer(strip);
            const { frame, tiers, fills } = painted.at(-1)!;
            expect(frame.transform.rotation).toBe(0);
            const view = worldView(frame);

            const boxTier = frame.canvases.filter(
                (placement) => tiers[placement.canvasId] === 'box',
            );
            const onScreen = boxTier.filter(
                (placement) =>
                    placement.x < view.right &&
                    placement.x + placement.width > view.left &&
                    placement.y < view.bottom &&
                    placement.y + placement.height > view.top,
            );
            const straddling = onScreen.filter(
                (placement) =>
                    placement.x < view.left ||
                    placement.x + placement.width > view.right ||
                    placement.y < view.top ||
                    placement.y + placement.height > view.bottom,
            );

            expect(onScreen.length).toBeLessThan(boxTier.length);
            expect(onScreen.length).toBeGreaterThan(straddling.length);
            expect(straddling).toHaveLength(2);
            expect(fills).toEqual(onScreen.map(rectOf));
        },
    );
});
