import { afterEach, describe, expect, it } from 'vitest';

import {
    flushSync,
    mountAnnotationShapeOverlayHost,
} from '../test/utils/annotationShapeTestHost';

const rect = (id: string, x: number) => ({
    id,
    type: 'Annotation',
    motivation: 'commenting',
    body: { type: 'TextualBody', value: id },
    target: `canvas-1#xywh=${x},20,30,40`,
});

describe('AnnotationShapeOverlay shape order', () => {
    let host: ReturnType<typeof mountAnnotationShapeOverlayHost> | null = null;

    afterEach(() => {
        host?.unmount();
        host = null;
        document.body.innerHTML = '';
    });

    it('keeps DOM order equal to annotation order when a shape is re-shown', () => {
        let hideFirst = false;
        host = mountAnnotationShapeOverlayHost(document.body, {
            annotations: [rect('a', 10), rect('b', 100), rect('c', 200)],
            canvasToScreen: (p) => (hideFirst && p.x < 50 ? null : p),
        });
        const order = () =>
            [
                ...document.querySelectorAll(
                    '[data-testid="annotation-shapes"] [data-annotation-id]',
                ),
            ].map((e) => e.getAttribute('data-annotation-id'));
        expect(order()).toEqual(['a', 'b', 'c']);

        hideFirst = true;
        host.tickFrame();
        flushSync();
        expect(order()).toEqual(['b', 'c']);

        hideFirst = false;
        host.tickFrame();
        flushSync();
        expect(order()).toEqual(['a', 'b', 'c']);
    });
});
