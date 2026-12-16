import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PanelStack, type PanelStackItem } from './PanelStack';
import { flushSync, signal } from '../reactive';
import { mountTestView } from '../test/utils/mountTestView';
import { ViewerState } from '../state/viewer';

type FakeAnimation = {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
    onfinish: (() => void) | null;
    currentTime: number;
    cancel(): void;
};

describe('PanelStack motion', () => {
    let animations: FakeAnimation[];
    let unmount: (() => void) | null = null;

    beforeEach(() => {
        animations = [];
        HTMLElement.prototype.animate = vi.fn(function (
            this: HTMLElement,
            keyframes: Keyframe[],
            options: KeyframeAnimationOptions,
        ) {
            const a: FakeAnimation = {
                keyframes,
                options,
                onfinish: null,
                currentTime: 0,
                cancel() {},
            };
            animations.push(a);
            return a as unknown as Animation;
        }) as unknown as HTMLElement['animate'];
    });

    afterEach(() => {
        unmount?.();
        unmount = null;
        document.body.innerHTML = '';
        delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
    });

    const panel = (id: string): PanelStackItem => ({
        id,
        title: id,
        render: () => document.createTextNode(id),
        close: () => {},
    });

    function mount(ids: string[]) {
        const panels = signal(ids.map(panel));
        unmount = mountTestView(document.body, new ViewerState(), () =>
            PanelStack({ panels: () => panels.get(), side: () => 'right' }),
        );
        flushSync();
        return panels;
    }

    const slot = (id: string) =>
        document.querySelector(`[data-panel-id="${id}"]`)?.parentElement as
            | HTMLElement
            | undefined;

    it('flies a closed panel out before removing it', () => {
        const panels = mount(['a', 'b']);
        const leaving = slot('a')!;

        panels.set([panel('b')]);
        flushSync();

        expect(slot('a')).toBe(leaving);
        expect(leaving.inert).toBe(true);
        const out = animations.find((a) => a.options.fill === 'forwards')!;
        expect(out.keyframes.at(-1)).toMatchObject({ opacity: 0 });

        out.onfinish?.();
        expect(slot('a')).toBeUndefined();
    });

    it('brings a panel reopened mid-flight back without rebuilding it', () => {
        const panels = mount(['a', 'b']);
        const leaving = slot('a')!;

        panels.set([panel('b')]);
        flushSync();
        panels.set([panel('a'), panel('b')]);
        flushSync();

        expect(slot('a')).toBe(leaving);
        expect(leaving.inert).toBe(false);
        expect(leaving.style.position).toBe('');
        expect(animations.at(-1)!.keyframes[0]).toMatchObject({ opacity: 0 });
    });
});
