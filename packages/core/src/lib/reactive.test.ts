import { describe, expect, it } from 'vitest';
import {
    afterFlush,
    computed,
    effect,
    effectRoot,
    flushSync,
    signal,
    syncEffect,
    TrackedMap,
} from './reactive';

describe('reactive engine', () => {
    it('releases a disposed scope’s computeds from long-lived sources', () => {
        const source = signal(1);
        const stop = effectRoot(() => {
            const doubled = computed(() => source.get() * 2);
            const quadrupled = computed(() => doubled.get() * 2);
            syncEffect(() => {
                quadrupled.get();
            });
        });
        expect(source.s.size).toBe(1);

        stop();

        expect(source.s.size).toBe(0);
    });

    it('releases computeds reading a long-lived tracked map', () => {
        const map = new TrackedMap<string, number>([['a', 1]]);
        const seen: number[] = [];
        const stop = effectRoot(() => {
            const a = computed(() => map.get('a') ?? 0);
            syncEffect(() => {
                seen.push(a.get());
            });
        });
        stop();
        map.set('a', 2);
        flushSync();

        expect(seen).toEqual([1]);
    });

    it('keeps unwatched computeds current without subscribing them', () => {
        const source = signal(1);
        const plusOne = computed(() => source.get() + 1);

        expect(plusOne.get()).toBe(2);
        source.set(5);
        expect(plusOne.get()).toBe(6);
        expect(source.s.size).toBe(0);
    });

    it('re-subscribes a computed when it is watched again', () => {
        const source = signal(1);
        const plusOne = computed(() => source.get() + 1);
        effectRoot(() => syncEffect(() => void plusOne.get()))();
        source.set(2);

        const seen: number[] = [];
        effectRoot(() => syncEffect(() => void seen.push(plusOne.get())));
        source.set(3);
        flushSync();

        expect(seen).toEqual([3, 4]);
    });

    it('runs afterFlush callbacks synchronously, after every pending effect', () => {
        const source = signal(0);
        const log: string[] = [];
        effectRoot(() => {
            effect(() => {
                if (source.get() === 0) return;
                log.push('first');
                afterFlush(() => log.push('after'));
            });
            effect(() => {
                if (source.get() > 0) log.push('second');
            });
        });
        flushSync();

        source.set(1);
        flushSync();

        expect(log).toEqual(['first', 'second', 'after']);
    });
});
