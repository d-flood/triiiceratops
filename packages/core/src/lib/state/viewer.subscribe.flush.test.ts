import { describe, expect, it } from 'vitest';

import { effect, effectRoot, flushSync } from '../reactive';
import { ViewerState } from './viewer';

describe('ViewerState.subscribe flushing', () => {
    it('does not flush pending effects', () => {
        const state = new ViewerState();
        let ran = false;
        const cleanup = effectRoot(() => {
            effect(() => {
                ran = true;
            });
        });

        const unsubscribe = state.subscribe(() => {});
        expect(ran).toBe(false);

        flushSync();
        expect(ran).toBe(true);

        unsubscribe();
        cleanup();
        state.destroy();
    });
});
