import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ThumbnailGallery from './ThumbnailGallery.svelte';
import { getPagedCanvasGroups } from './viewerControls';
import {
    GALLERY_EXPANDED_MOUNT_ALL,
    getGalleryThumbItemHeight,
    getGalleryThumbSize,
} from './galleryGeometry';
import { manifestsState } from '../state/manifests.svelte';
import { VIEWER_STATE_KEY, ViewerState } from '../state/viewer.svelte';

/**
 * The gallery mounts only the thumbnails near its viewport, however long the
 * manifest, while its track keeps the whole list's length.
 *
 * happy-dom has no layout, so the viewport measures zero: the window is the
 * overscan alone, which is enough to show it stays bounded and follows the
 * scroll position.
 */

const COUNT = 5000;
const GAP = 6;
const MANIFEST = 'https://example.org/windowed/manifest';
const canvasId = (index: number) => `${MANIFEST}/canvas/${index}`;

function manifestOf(id: string, count: number) {
    return {
        '@context': 'http://iiif.io/api/presentation/3/context.json',
        id,
        type: 'Manifest',
        label: { en: [`${count} pages`] },
        items: Array.from({ length: count }, (_, index) => ({
            id: `${id}/canvas/${index}`,
            type: 'Canvas',
            label: { en: [`p. ${index + 1}`] },
            width: 800,
            height: 1000,
            thumbnail: [
                { id: `https://example.org/thumb/${index}.jpg`, type: 'Image' },
            ],
        })),
    };
}

const manifest = manifestOf(MANIFEST, COUNT);

describe('windowed thumbnail gallery', () => {
    let state: ViewerState;
    let target: HTMLElement;
    let app: ReturnType<typeof mount>;

    beforeEach(async () => {
        state = new ViewerState();
        await state.setManifestData(MANIFEST, manifest);
        state.setCanvas(canvasId(0));
        state.showThumbnailGallery = true;
        target = document.createElement('div');
        document.body.appendChild(target);
        app = mount(ThumbnailGallery, {
            target,
            context: new Map([[VIEWER_STATE_KEY, state]]),
        });
        flushSync();
    });

    afterEach(async () => {
        await unmount(app);
        manifestsState.clearManifest(MANIFEST);
        target.remove();
        vi.restoreAllMocks();
    });

    const items = () => target.querySelectorAll('.thumb-item');
    const item = (index: number) =>
        target.querySelector(`[data-id="${canvasId(index)}"]`);
    const content = () =>
        target.querySelector('.gallery-content') as HTMLElement;

    /** A browser fires `scroll` when a scroller moves; happy-dom does not. */
    function scrollStrip(left: number) {
        content().scrollLeft = left;
        content().dispatchEvent(new Event('scroll'));
        flushSync();
    }

    function setSize(size: number) {
        state.updateConfig({
            ...state.config,
            gallery: { ...state.config.gallery, size },
        });
        flushSync();
    }

    async function remountExpanded() {
        await unmount(app);
        state.galleryExpanded = true;
        app = mount(ThumbnailGallery, {
            target,
            context: new Map([[VIEWER_STATE_KEY, state]]),
        });
        flushSync();
    }

    it('keeps the strip at its scroll offset when the thumbnail size changes', () => {
        scrollStrip(20_000);
        setSize(140);
        expect(content().scrollLeft).toBe(20_000);
    });

    it("keeps an expanded gallery's first visible row in place when the thumbnail size changes", async () => {
        await remountExpanded();
        // With no layout to measure, every thumbnail is a row of its own.
        const row = (size: number) => getGalleryThumbItemHeight(size) + GAP;
        content().scrollTop = 100 * row(100) + 30;
        content().dispatchEvent(new Event('scroll'));
        flushSync();

        setSize(140);

        expect(content().scrollTop).toBe(100 * row(140) + 30);
        content().dispatchEvent(new Event('scroll'));
        flushSync();
        expect(item(100)).not.toBeNull();
    });

    it('mounts a bounded number of thumbnails out of 5,000', () => {
        expect(items().length).toBeGreaterThan(0);
        expect(items().length).toBeLessThan(20);
        expect(item(0)).not.toBeNull();
        expect(item(COUNT - 1)).toBeNull();
    });

    it('keeps the track as long as every thumbnail end to end', () => {
        const { w } = getGalleryThumbSize(state.galleryExtent, [0.8], false);
        const track = target.querySelector('.gallery-track') as HTMLElement;
        expect(Number.parseFloat(track.style.width)).toBeCloseTo(
            COUNT * w + (COUNT - 1) * GAP,
            3,
        );
    });

    it('follows the scroll position', () => {
        const { w } = getGalleryThumbSize(state.galleryExtent, [0.8], false);
        scrollStrip(3000 * (w + GAP));

        expect(item(0)).toBeNull();
        expect(item(3000)).not.toBeNull();
        expect(items().length).toBeLessThan(20);
        // Placed at its own offset on the track, not at the start of it.
        expect(
            Number.parseFloat(
                (item(3000) as HTMLElement).style.insetInlineStart,
            ),
        ).toBeCloseTo(3000 * (w + GAP), 3);
    });

    it('scrolls to and mounts the current canvas after navigating far', () => {
        const scroll = vi.spyOn(Element.prototype, 'scrollTo');

        state.setCanvas(canvasId(4321));
        flushSync();

        expect(scroll).toHaveBeenCalledTimes(1);
        const { left } = scroll.mock.calls[0][0] as ScrollToOptions;
        scrollStrip(left!);

        const selected = target.querySelectorAll('.thumb-item.selected');
        expect(selected).toHaveLength(1);
        expect(selected[0].getAttribute('data-id')).toBe(canvasId(4321));
        expect(items().length).toBeLessThan(20);
    });

    it('does no per-canvas work on navigation', () => {
        const choice = vi.spyOn(state, 'getSelectedChoice');
        const claimed = vi.spyOn(state, 'isCanvasClaimed');

        state.setCanvas(canvasId(2500));
        flushSync();
        scrollStrip(content().scrollLeft);

        expect(choice.mock.calls.length).toBeLessThan(50);
        expect(claimed.mock.calls.length).toBeLessThan(50);
    });

    it('keeps a focused thumbnail mounted while it is scrolled away', () => {
        const focused = item(1) as HTMLButtonElement;
        focused.focus();
        flushSync();

        scrollStrip(200_000);

        expect(focused.isConnected).toBe(true);
        expect(document.activeElement).toBe(focused);
        // Its neighbours stay too, so Tab has somewhere to go.
        expect(item(0)).not.toBeNull();
        expect(item(2)).not.toBeNull();
        expect(item(3)).toBeNull();
        expect(items().length).toBeLessThan(25);

        focused.blur();
        flushSync();
        expect(item(1)).toBeNull();
    });
});

/**
 * An expanded gallery small enough to mount whole scrolls with no DOM work; past
 * the cutoff it windows like the docked strip and rail, which always do.
 */
describe('expanded gallery cutoff', () => {
    const SMALL = 'https://example.org/cutoff/small';
    const LARGE = 'https://example.org/cutoff/large';
    let state: ViewerState;
    let target: HTMLElement;
    let app: ReturnType<typeof mount> | undefined;

    beforeEach(() => {
        state = new ViewerState();
        target = document.createElement('div');
        document.body.appendChild(target);
    });

    afterEach(async () => {
        if (app) await unmount(app);
        app = undefined;
        manifestsState.clearManifest(SMALL);
        manifestsState.clearManifest(LARGE);
        target.remove();
    });

    async function open(
        count: number,
        expanded: boolean,
        mode: 'individuals' | 'paged' = 'individuals',
    ) {
        await state.setManifestData(SMALL, manifestOf(SMALL, count));
        state.viewingMode = mode;
        state.showThumbnailGallery = true;
        state.galleryExpanded = expanded;
        app = mount(ThumbnailGallery, {
            target,
            context: new Map([[VIEWER_STATE_KEY, state]]),
        });
        flushSync();
    }

    const items = () => target.querySelectorAll('.thumb-item');
    const content = () =>
        target.querySelector('.gallery-content') as HTMLElement;

    it('mounts every button of an expanded gallery at the cutoff, and scrolling leaves them be', async () => {
        await open(GALLERY_EXPANDED_MOUNT_ALL, true);
        expect(items()).toHaveLength(GALLERY_EXPANDED_MOUNT_ALL);
        const first = items()[0];

        content().scrollTop = 20_000;
        content().dispatchEvent(new Event('scroll'));
        flushSync();

        expect(items()).toHaveLength(GALLERY_EXPANDED_MOUNT_ALL);
        expect(items()[0]).toBe(first);
    });

    it('windows an expanded gallery one button past the cutoff', async () => {
        await open(GALLERY_EXPANDED_MOUNT_ALL + 1, true);
        expect(items().length).toBeGreaterThan(0);
        expect(items().length).toBeLessThan(20);
    });

    it('windows the docked strip whatever its size', async () => {
        await open(GALLERY_EXPANDED_MOUNT_ALL, false);
        expect(items().length).toBeGreaterThan(0);
        expect(items().length).toBeLessThan(20);
    });

    it('counts buttons, so a paged manifest past the cutoff in canvases can still mount whole', async () => {
        await open(GALLERY_EXPANDED_MOUNT_ALL + 2, true, 'paged');
        const buttons = getPagedCanvasGroups(
            state.canvases,
            state.pagedOffset,
        ).length;

        expect(buttons).toBeLessThanOrEqual(GALLERY_EXPANDED_MOUNT_ALL);
        expect(items()).toHaveLength(buttons);
    });

    it('mounts whole on expanding and windows again on collapsing, keeping focus', async () => {
        await open(GALLERY_EXPANDED_MOUNT_ALL, false);
        const focused = items()[1] as HTMLButtonElement;
        focused.focus();
        flushSync();

        state.galleryExpanded = true;
        flushSync();
        expect(items()).toHaveLength(GALLERY_EXPANDED_MOUNT_ALL);

        state.galleryExpanded = false;
        flushSync();
        expect(items().length).toBeLessThan(20);
        expect(focused.isConnected).toBe(true);
        expect(document.activeElement).toBe(focused);
    });

    it('windows once a new manifest takes an expanded gallery past the cutoff', async () => {
        await open(50, true);
        expect(items()).toHaveLength(50);

        await state.setManifestData(
            LARGE,
            manifestOf(LARGE, GALLERY_EXPANDED_MOUNT_ALL + 1),
        );
        flushSync();

        expect(items().length).toBeGreaterThan(0);
        expect(items().length).toBeLessThan(20);
        expect(items()[0].getAttribute('data-id')).toBe(`${LARGE}/canvas/0`);
    });
});
