/**
 * **Work the renderer must not do.**
 *
 * A painted frame plans the whole scene, so a frame nobody needed is the
 * costliest thing a quiet viewer can do, and nothing on screen says it
 * happened. Counted here through core's own paint-layer hook, which runs once
 * per painted frame and is handed that frame's laid-out world.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from '../test/utils/tick';

import { createCanvasRenderer } from './canvasRenderer';
import { effectRoot } from '../reactive';
import type { PaintCanvasPlacement } from './paintLayers';
import { m } from '../state/i18n';
import { ViewerState } from '../state/viewer';
import { installViewerSurface } from '../test/utils/mockViewerSurface';

const MANIFEST = JSON.parse(
    readFileSync(
        join(
            import.meta.dirname,
            '../test/fixtures/manifests/cookbook/0009-book-1.json',
        ),
        'utf8',
    ),
);
const MANIFEST_ID: string = MANIFEST.id;
const FIRST_CANVAS: string = MANIFEST.items[0].id;
const THIRD_CANVAS: string = MANIFEST.items[2].id;

async function wait(ms: number) {
    await tick();
    await new Promise((resolve) => setTimeout(resolve, ms));
    await tick();
}

function mouse(type: string, init: PointerEventInit): PointerEvent {
    return new PointerEvent(type, {
        pointerId: 1,
        pointerType: 'mouse',
        clientX: 200,
        clientY: 200,
        ...init,
    });
}

describe('the renderer at rest', () => {
    const mockFetch = vi.fn();
    let surface: ReturnType<typeof installViewerSurface>;
    let root: HTMLDivElement;
    let canvas: HTMLCanvasElement;
    let disposeRoot: (() => void) | null = null;
    let detach: (() => void) | undefined;

    beforeEach(() => {
        vi.stubGlobal('fetch', mockFetch);
        mockFetch.mockImplementation(async () => ({
            ok: true,
            json: async () => MANIFEST,
        }));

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
        vi.restoreAllMocks();
    });

    async function mountRenderer(
        viewingMode: ViewerState['viewingMode'] = 'individuals',
    ) {
        const viewerState = new ViewerState(MANIFEST_ID, FIRST_CANVAS);
        viewerState.viewingMode = viewingMode;
        await wait(150);

        const painted: Array<readonly PaintCanvasPlacement[]> = [];
        viewerState.registerPaintLayer({
            id: 'test:frames',
            draw: (_, frame) => {
                painted.push(frame.canvases);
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
        return { viewerState, renderer, painted };
    }

    /** Wait until no frame has been painted for a while. */
    async function quiet(painted: unknown[]) {
        let seen = -1;
        for (let poll = 0; poll < 100 && painted.length !== seen; poll += 1) {
            seen = painted.length;
            await wait(100);
        }
    }

    it('paints nothing while a mouse hovers with no button held', async () => {
        const { renderer, painted } = await mountRenderer();
        const before = painted.length;
        expect(before).toBeGreaterThan(0);

        for (let step = 0; step < 10; step += 1) {
            renderer.handlers.pointermove(
                mouse('pointermove', { buttons: 0, clientX: 200 + step }),
            );
        }
        await wait(100);

        expect(painted.length).toBe(before);
    });

    it('still releases, and repaints for, a press whose button-up it never heard', async () => {
        const { renderer, painted } = await mountRenderer();
        canvas.releasePointerCapture = () => {};

        renderer.handlers.pointerdown(
            mouse('pointerdown', { button: 0, buttons: 1 }),
        );
        await quiet(painted);
        const before = painted.length;

        renderer.handlers.pointermove(mouse('pointermove', { buttons: 0 }));
        await quiet(painted);
        expect(painted.length).toBeGreaterThan(before);

        // Released: the next hover is untracked again.
        const released = painted.length;
        renderer.handlers.pointermove(mouse('pointermove', { buttons: 0 }));
        await wait(100);
        expect(painted.length).toBe(released);
    });

    it('keeps the laid-out world across navigation in continuous mode', async () => {
        const { viewerState, renderer, painted } =
            await mountRenderer('continuous');
        const world = painted.at(-1)!;
        expect(world).toHaveLength(MANIFEST.items.length);

        viewerState.setCanvas(THIRD_CANVAS);
        renderer.refitForCurrentWorld();
        const before = painted.length;
        await quiet(painted);

        expect(painted.length).toBeGreaterThan(before);
        expect(painted.at(-1)).toBe(world);
    });

    it('lays out a new world on navigation outside continuous mode', async () => {
        const { viewerState, renderer, painted } = await mountRenderer();
        const world = painted.at(-1)!;

        viewerState.setCanvas(THIRD_CANVAS);
        renderer.refitForCurrentWorld();
        await quiet(painted);

        expect(painted.at(-1)).not.toBe(world);
        expect(painted.at(-1)!.map((rect) => rect.canvasId)).toEqual([
            THIRD_CANVAS,
        ]);
    });
});
