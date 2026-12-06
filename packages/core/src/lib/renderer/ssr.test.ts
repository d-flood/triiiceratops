/**
 * @vitest-environment node
 *
 * The Canvas2D renderer and view modules on a server.
 *
 * The environment override removes browser globals entirely, so an accidental
 * module-scope `window` / `document` access anywhere in the renderer or view
 * module graph is a hard failure here.
 */

import { describe, expect, it } from 'vitest';

describe('renderer module evaluation', () => {
    it('has no browser globals to touch', () => {
        expect((globalThis as { window?: unknown }).window).toBeUndefined();
        expect((globalThis as { document?: unknown }).document).toBeUndefined();
    });

    it('imports the whole renderer graph without reaching for anything', async () => {
        const [planner, painter, math, descriptors, renderer, host] =
            await Promise.all([
                import('./planScene'),
                import('./paintScene'),
                import('./viewportMath'),
                import('./canvasDescriptors'),
                import('./canvasRenderer.svelte'),
                import('../views/CanvasHost'),
            ]);

        expect(typeof planner.planScene).toBe('function');
        expect(typeof painter.paintScene).toBe('function');
        expect(typeof math.canvasToScreen).toBe('function');
        expect(typeof descriptors.toPlannerCanvases).toBe('function');
        expect(typeof renderer.createCanvasRenderer).toBe('function');
        expect(typeof host.CanvasHost).toBe('function');
    });
});
