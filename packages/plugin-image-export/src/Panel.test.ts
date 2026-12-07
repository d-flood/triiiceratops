import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
    createTestViewerContext,
    flush,
} from '@triiiceratops/plugin-sdk/testing';

import { mountView } from 'triiiceratops/ui';

import { catalog } from './catalog';
import { Panel } from './Panel';

const MANIFEST = 'https://example.org/manifest';
const CANVAS = `${MANIFEST}/canvas/one`;

function image(id: string) {
    return {
        id: `${MANIFEST}/anno/${id}`,
        type: 'Annotation',
        motivation: 'painting',
        target: CANVAS,
        body: {
            id: `https://example.org/iiif/${id}/full/full/0/default.jpg`,
            type: 'Image',
            format: 'image/jpeg',
            width: 1000,
            height: 1200,
        },
    };
}

const manifest = {
    '@context': 'http://iiif.io/api/presentation/3/context.json',
    id: MANIFEST,
    type: 'Manifest',
    label: { en: ['Two images'] },
    items: [
        {
            id: CANVAS,
            type: 'Canvas',
            label: { en: ['one'] },
            width: 1000,
            height: 1200,
            items: [
                {
                    id: `${MANIFEST}/page/one`,
                    type: 'AnnotationPage',
                    items: [image('a'), image('b')],
                },
            ],
        },
    ],
};

describe('image export panel', () => {
    let target: HTMLElement;

    beforeEach(() => {
        target = document.createElement('div');
        document.body.appendChild(target);
    });

    afterEach(() => {
        target.remove();
    });

    it('renders the attributes it passes to the Select and Button primitives', async () => {
        const tc = createTestViewerContext({
            catalog,
            fixtures: { manifest: { id: MANIFEST, json: manifest } },
        });
        await flush();

        const unmount = mountView(target, () => Panel(tc.context));
        await flush();

        const mode = target.querySelector('[data-tri-id-mode]');
        const resolution = target.querySelector('[data-tri-id-resolution]');
        expect(mode?.tagName).toBe('SELECT');
        expect(mode?.id).toBe('tri-id-mode');
        expect(mode?.getAttribute('aria-label')).toBe(
            catalog.en!.image_download_mode,
        );
        expect(resolution?.tagName).toBe('SELECT');
        expect(resolution?.id).toBe('tri-id-resolution');
        expect(target.querySelector('[data-tri-id-download]')?.tagName).toBe(
            'BUTTON',
        );

        unmount();
    });

    it('lists the resolutions in the visible picker once they load', async () => {
        const tc = createTestViewerContext({
            catalog,
            fixtures: { manifest: { id: MANIFEST, json: manifest } },
        });
        await flush();

        const unmount = mountView(target, () => Panel(tc.context));
        await flush();
        await new Promise((resolve) => setTimeout(resolve, 0));
        await flush();

        const picker = target.querySelector<HTMLSelectElement>(
            '[data-tri-id-resolution]',
        )!;
        const listed = Array.from(picker.options, (option) => option.text);
        expect(listed).toEqual([
            catalog.en!.image_download_resolution_placeholder,
            'Original (1000 × 1200px)',
            '50% (500 × 600px)',
            '25% (250 × 300px)',
        ]);
        expect(picker.selectedOptions[0]?.text).toBe(
            'Original (1000 × 1200px)',
        );

        unmount();
    });
});
