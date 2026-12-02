import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    GALLERY_THUMB_VARS,
    getGalleryLayout,
    getGalleryScrollTarget,
    getGalleryThumbAspect,
    getGalleryThumbFrameHeight,
    getGalleryThumbFrameWidth,
    getGalleryThumbItemHeight,
    getGalleryThumbItemWidth,
    getGalleryThumbSize,
    getGalleryWindow,
} from './galleryGeometry';

/**
 * The gallery's thumbnail arithmetic. Pinned numerically because the numbers are
 * consumed in three places that only line up if they agree: `ThumbnailGallery`
 * (which lays the thumbnails out), its scoped CSS (which reads them as custom
 * properties), and `TriiiceratopsViewer` (which sizes the docked band and rail
 * from `gallery.size` directly).
 *
 * Everything here derives a THUMBNAIL from the gallery's committed extent, never
 * the reverse. `gallery.size` is the band's height or the rail's width, and a
 * thumbnail gets what is left of it — which is why a landscape page can be shown
 * at the rail's full width instead of being shrunk to fit a width guessed from a
 * portrait page.
 */
describe('gallery thumbnail geometry', () => {
    /** Sizes spanning the settings slider's range, plus its two ends. */
    const SIZES = [90, 120, 150, 340];

    /**
     * A strip row is the band's height less the track's padding and the slack the
     * band keeps back. Stated explicitly by the strip rather than left intrinsic:
     * the band's height is fixed by the config, so a row that worked its own height
     * out separately could exceed it and be clipped.
     */
    it('fits a thumbnail button inside the band it was given', () => {
        expect(getGalleryThumbItemHeight(150)).toBe(140);
        expect(getGalleryThumbItemHeight(120)).toBe(110);

        for (const size of SIZES) {
            // The track's padding (8) and the band's slack (2).
            expect(getGalleryThumbItemHeight(size)).toBe(size - 10);
            // Never wider than the band it has to fit in.
            expect(getGalleryThumbItemHeight(size)).toBeLessThan(size);
        }
    });

    /**
     * The frame is the row less the button's own chrome — its padding, the gap under
     * the frame, and the single label line. That chrome is a fixed cost, so a taller
     * band buys frame height one-for-one.
     */
    it('spends the button chrome out of the extent, not on top of it', () => {
        expect(getGalleryThumbFrameHeight(150)).toBe(112);
        expect(getGalleryThumbFrameHeight(120)).toBe(82);

        for (const size of SIZES) {
            expect(getGalleryThumbFrameHeight(size)).toBe(size - 38);
            expect(
                getGalleryThumbItemHeight(size) -
                    getGalleryThumbFrameHeight(size),
            ).toBe(28);
        }
    });

    /**
     * The rail's width, less the track's padding and the button's. No slack: a
     * vertical track scrolls on the free axis, so a row that rounds up costs a pixel
     * of scroll rather than being clipped.
     */
    it('fits a thumbnail button inside the rail it was given', () => {
        expect(getGalleryThumbItemWidth(150)).toBe(142);
        expect(getGalleryThumbFrameWidth(150)).toBe(134);

        for (const size of SIZES) {
            expect(getGalleryThumbItemWidth(size)).toBe(size - 8);
            expect(getGalleryThumbFrameWidth(size)).toBe(size - 16);
            // Fits the rail, so a thumbnail never spills out of both its edges.
            expect(getGalleryThumbItemWidth(size)).toBeLessThan(size);
        }
    });

    /**
     * A paged pair needs no arithmetic of its own. Width-constrained, its two panes
     * split the frame with a gap between them and the pair comes out shorter than a
     * single page — so the halves are whole pages, not pages cropped in half.
     */
    it('leaves room for two panes and a gap in a width-constrained frame', () => {
        const PANE_GAP = 1;

        for (const size of SIZES) {
            const pane = (getGalleryThumbFrameWidth(size) - PANE_GAP) / 2;
            expect(pane).toBeGreaterThan(0);
            expect(pane * 2 + PANE_GAP).toBe(getGalleryThumbFrameWidth(size));
        }
    });

    /**
     * The chrome around a frame is a fixed cost, so a small enough `gallery.size`
     * would derive a zero or negative frame and render a row of labels with nothing
     * above them. The slider does not go low enough to reach that; a host writing
     * the config directly can, so the floor is in the arithmetic rather than in the
     * control.
     */
    it('never derives a frame too small to be an image', () => {
        for (const size of [0, 1, 20, 50, 61]) {
            expect(getGalleryThumbFrameHeight(size)).toBeGreaterThanOrEqual(24);
            expect(getGalleryThumbFrameWidth(size)).toBeGreaterThanOrEqual(24);
        }
    });

    /**
     * The tab still meets WCAG 2.5.8 on size — 24px is published as
     * `--ui-caret-tab` and is the tab's own short axis wherever it is drawn. A
     * docked gallery does not buy that size out of its own thickness: the tab is
     * drawn over the middle thumbnail (above it, so it is neither obscured nor
     * unclickable). `a11y-axe.spec.ts` is what fails the build.
     */
    it('keeps the tab itself at the WCAG 2.5.8 minimum', () => {
        expect(GALLERY_THUMB_VARS).toContain('--ui-caret-tab: 24px');
    });

    /**
     * A thumbnail takes its canvas's declared shape, so its size is known before any
     * image loads; a canvas with no usable dimensions stands in as a portrait page.
     */
    it("draws a thumbnail at its canvas's declared aspect, else portrait 3:4", () => {
        expect(getGalleryThumbAspect({ width: 800, height: 1000 })).toBe(0.8);
        expect(getGalleryThumbAspect({ width: 1200, height: 500 })).toBe(2.4);
        for (const canvas of [
            {},
            { width: 800 },
            { width: 0, height: 1000 },
            { width: 800, height: -1 },
            undefined,
        ]) {
            expect(getGalleryThumbAspect(canvas)).toBe(0.75);
        }
    });

    /**
     * The pixels the thumbnail button spends around its frame are owned here and
     * published to the component's CSS, so the stylesheet never restates a value
     * the thumbnail was measured from.
     */
    it('publishes the button geometry as CSS custom properties', () => {
        expect(GALLERY_THUMB_VARS).toBe(
            '--ui-thumb-pad: 4px; --ui-thumb-gap: 4px; ' +
                '--ui-thumb-pane-gap: 1px; ' +
                '--ui-thumb-label-line: 16px; --ui-caret-tab: 24px',
        );
    });

    /**
     * The numbers that CSS owns rather than this module: the track padding and gap
     * are shared layout tokens, so they are mirrored here and pinned against their
     * declarations. Everything else flows the other way (TS → CSS) and cannot drift.
     */
    it('mirrors the track padding and gap tokens from layout.css', () => {
        // Resolved off `import.meta.url` without a literal inside `new URL()`:
        // Vite rewrites that pattern into an asset URL, which is not a path.
        const here = dirname(fileURLToPath(import.meta.url));
        const layoutCss = readFileSync(
            resolve(here, '../../styles/layout.css'),
            'utf8',
        );

        // 0.25rem per side = the 8px the thumbnail budgets for the track.
        expect(layoutCss).toContain('--ui-gallery-pad: 0.25rem;');
        // 0.375rem = the 6px the layout leaves between thumbnails.
        expect(layoutCss).toContain('--ui-gallery-gap: 0.375rem;');
    });
});

/**
 * Where each thumbnail sits on the track, worked out from canvas dimensions alone so
 * the gallery can mount only the thumbnails near the viewport and still scroll the
 * whole list's length.
 */
describe('gallery track layout', () => {
    const GAP = 6;
    const PAD = 4;
    // Size 100: a 62px-tall frame in a band, an 84px-wide frame in a rail.
    const band = (...aspects: number[]) =>
        getGalleryThumbSize(100, aspects, false);
    const rail = (...aspects: number[]) =>
        getGalleryThumbSize(100, aspects, true);

    it('sizes a band thumbnail by its canvas shape, a pair by both', () => {
        expect(band(0.75)).toEqual({ w: 62 * 0.75 + 8, h: 90 });
        expect(band(2)).toEqual({ w: 62 * 2 + 8, h: 90 });
        // Two panes and the 1px gap between them.
        expect(band(0.75, 0.5)).toEqual({ w: 62 * 1.25 + 1 + 8, h: 90 });
        // Reading order flips the panes, never the size.
        expect(band(0.5, 0.75)).toEqual(band(0.75, 0.5));
    });

    it('sizes a rail thumbnail by its canvas shape, a pair by its taller page', () => {
        expect(rail(0.75)).toEqual({ w: 92, h: 84 / 0.75 + 28 });
        expect(rail(2)).toEqual({ w: 92, h: 84 / 2 + 28 });
        const pane = (84 - 1) / 2;
        expect(rail(0.75, 2)).toEqual({ w: 92, h: pane / 0.75 + 28 });
        expect(rail(2, 0.75)).toEqual(rail(0.75, 2));
    });

    it('lays a strip out end to end, one line per thumbnail', () => {
        const sizes = [band(0.75), band(2), band(0.75, 0.5)];
        const layout = getGalleryLayout(sizes, true, 0);

        const [a, b, c] = sizes.map((size) => size.w);
        expect(layout.x).toEqual([0, a + GAP, a + b + 2 * GAP]);
        expect(layout.lines).toEqual([0, 1, 2]);
        expect(layout.starts).toEqual(layout.x);
        expect(layout.ends).toEqual([a, a + GAP + b, a + b + c + 2 * GAP]);
        expect(layout.extent).toBe(a + b + c + 2 * GAP);
    });

    it('wraps rows to the track width, centred, each as tall as its tallest', () => {
        const sizes = [rail(0.75), rail(2), rail(1), rail(0.5), rail(0.75)];
        // Room for two 92px thumbnails and a gap, not three.
        const layout = getGalleryLayout(sizes, false, 2 * 92 + GAP + 50);
        const left = 25;
        const solo = (2 * 92 + GAP + 50 - 92) / 2;

        expect(layout.lines).toEqual([0, 2, 4]);
        expect(layout.x).toEqual([
            left,
            left + 92 + GAP,
            left,
            left + 92 + GAP,
            solo,
        ]);
        const row0 = 84 / 0.75 + 28;
        const row1 = 84 / 0.5 + 28;
        const row2 = 84 / 0.75 + 28;
        expect(layout.starts).toEqual([0, row0 + GAP, row0 + row1 + 2 * GAP]);
        expect(layout.y).toEqual([
            0,
            0,
            row0 + GAP,
            row0 + GAP,
            row0 + row1 + 2 * GAP,
        ]);
        expect(layout.extent).toBe(row0 + row1 + row2 + 2 * GAP);
    });

    it('puts every thumbnail on one row when the track is wider than them all', () => {
        const sizes = [band(0.75), band(0.75), band(0.75)];
        const layout = getGalleryLayout(sizes, false, 10_000);
        expect(layout.lines).toEqual([0]);
        expect(layout.extent).toBe(90);
        expect(layout.x[0]).toBe((10_000 - 3 * sizes[0].w - 2 * GAP) / 2);
    });

    it('gives a thumbnail wider than the track a row of its own', () => {
        const layout = getGalleryLayout([rail(1), rail(1)], false, 50);
        expect(layout.lines).toEqual([0, 1]);
        // Centred, so it overhangs both edges equally.
        expect(layout.x).toEqual([-21, -21]);
    });

    it('lays out an empty list as an empty track', () => {
        const layout = getGalleryLayout([], false, 500);
        expect(layout).toEqual({
            x: [],
            y: [],
            lines: [],
            starts: [],
            ends: [],
            extent: 0,
        });
        expect(getGalleryWindow(layout, -100, 100)).toEqual([0, 0]);
    });

    describe('window', () => {
        // Ten 100px thumbnails, 6px apart: thumbnail n spans [106n, 106n + 100].
        const strip = getGalleryLayout(
            Array.from({ length: 10 }, () => ({ w: 100, h: 90 })),
            true,
            0,
        );

        it('takes the thumbnails reaching into the range', () => {
            expect(getGalleryWindow(strip, 300, 500)).toEqual([2, 5]);
            // A range inside one thumbnail.
            expect(getGalleryWindow(strip, 220, 230)).toEqual([2, 3]);
            // A range inside a gap touches neither neighbour.
            expect(getGalleryWindow(strip, 101, 105)).toEqual([1, 1]);
        });

        it('stops at the first and last thumbnails', () => {
            expect(getGalleryWindow(strip, -500, 50)).toEqual([0, 1]);
            expect(getGalleryWindow(strip, 1000, 1500)).toEqual([9, 10]);
        });

        it('takes them all when the viewport is longer than the track', () => {
            expect(getGalleryWindow(strip, -200, 5000)).toEqual([0, 10]);
        });

        it('takes whole rows', () => {
            const grid = getGalleryLayout(
                Array.from({ length: 10 }, () => ({ w: 100, h: 90 })),
                false,
                320,
            );
            // Three per row: rows start at buttons 0, 3, 6, 9, every 96px.
            expect(grid.lines).toEqual([0, 3, 6, 9]);
            expect(getGalleryWindow(grid, 0, 200)).toEqual([0, 9]);
            expect(getGalleryWindow(grid, 100, 150)).toEqual([3, 6]);
            expect(getGalleryWindow(grid, 300, 400)).toEqual([9, 10]);
        });

        it('starts at the line a scroll offset falls on, or the next after a gap', () => {
            const at = (pos: number) => getGalleryWindow(strip, pos, pos)[0];
            expect(at(0)).toBe(0);
            expect(at(350)).toBe(3);
            expect(at(103)).toBe(1);
            expect(at(5000)).toBe(10);
        });
    });

    describe('scroll target', () => {
        it('centres a thumbnail in the viewport', () => {
            expect(getGalleryScrollTarget(1000, 100, 500, 0, true)).toBe(
                1000 + PAD - 200,
            );
        });

        it('moves the least distance that shows a thumbnail whole', () => {
            // Before the viewport: its start goes to the top.
            expect(getGalleryScrollTarget(100, 100, 500, 800, false)).toBe(
                100 + PAD,
            );
            // After it: its end goes to the bottom.
            expect(getGalleryScrollTarget(1000, 100, 500, 0, false)).toBe(
                1000 + PAD + 100 - 500,
            );
            // Already whole on screen: stays put.
            expect(getGalleryScrollTarget(300, 100, 500, 200, false)).toBe(200);
        });
    });
});
