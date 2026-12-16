import {
    mountViewer as mount,
    tick,
    unmountViewer as unmount,
    reactiveProps,
} from '../test/utils/mountTestView';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Viewer as TriiiceratopsViewer } from './Viewer';
import type { ViewerState } from '../state/viewer';

async function settle() {
    await tick();
    await new Promise((r) => setTimeout(r, 0));
    await tick();
}

describe('a closing panel column', () => {
    let target: HTMLElement;

    beforeEach(() => {
        target = document.createElement('div');
        document.body.appendChild(target);
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
            new DOMRect(0, 0, 1200, 800),
        );
        HTMLElement.prototype.animate = vi.fn(
            () =>
                ({
                    cancel() {},
                    reverse() {},
                    onfinish: null,
                    effect: { updateTiming() {} },
                }) as unknown as Animation,
        );
    });

    afterEach(() => {
        target.remove();
        vi.restoreAllMocks();
        delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
    });

    it('keeps the gallery content while the band slides shut', async () => {
        const props = reactiveProps({
            manifestJson: {
                '@context': 'http://iiif.io/api/presentation/3/context.json',
                id: 'http://example.org/outro',
                type: 'Manifest',
                label: { en: ['outro'] },
                items: [1, 2, 3].map((n) => ({
                    id: `http://example.org/outro/canvas/${n}`,
                    type: 'Canvas',
                    label: { en: [`${n}`] },
                    width: 100,
                    height: 100,
                    items: [],
                })),
            },
            config: {
                gallery: { open: true, dockPosition: 'bottom' as const },
            },
            viewerState: undefined as ViewerState | undefined,
        });
        const app = mount(TriiiceratopsViewer, { target, props });
        await settle();
        const before = target.querySelectorAll('.gallery-root').length;
        expect(before).toBe(1);

        props.viewerState!.toggleThumbnailGallery();
        await settle();

        expect(target.querySelectorAll('.gallery-root')).toHaveLength(1);
        await unmount(app);
    });

    it('is inert while it slides out and live again if reopened', async () => {
        const props = reactiveProps({
            viewerState: undefined as ViewerState | undefined,
        });
        const app = mount(TriiiceratopsViewer, { target, props });
        await settle();
        const vs = props.viewerState!;

        vs.toggleMetadataPanel();
        await settle();
        const host = target.querySelector<HTMLElement>('.panel-host')!;
        expect(host.inert).toBe(false);

        vs.toggleMetadataPanel();
        await settle();
        expect(target.querySelector('.panel-host')).toBe(host);
        expect(host.inert).toBe(true);

        vs.toggleMetadataPanel();
        await settle();
        expect(host.inert).toBe(false);
        await unmount(app);
    });
});
