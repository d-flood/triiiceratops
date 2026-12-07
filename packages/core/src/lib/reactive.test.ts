import { describe, expect, it } from 'vitest';
import {
    afterFlush,
    computed,
    effect,
    effectRoot,
    flushSync,
    onPause,
    pausable,
    setReadHook,
    signal,
    syncEffect,
    TrackedMap,
    untrack,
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

    it('reports only reads made outside the engine to a host read hook', () => {
        const source = signal(1);
        const reported: object[] = [];
        setReadHook((s) => reported.push(s));
        try {
            const doubled = computed(() => source.get() * 2);
            const stop = effectRoot(() => syncEffect(() => void source.get()));
            untrack(() => source.get());
            expect(reported).toEqual([]);

            source.get();
            doubled.get();
            expect(reported).toEqual([source, doubled]);
            stop();
        } finally {
            setReadHook(null);
        }
    });

    it('watches a reported source until released', () => {
        const source = signal(1);
        const watch = setReadHook(null);
        let changes = 0;
        const release = watch(source, () => changes++);

        source.set(2);
        flushSync();
        release();
        source.set(3);
        flushSync();

        expect(changes).toBe(1);
        expect(source.s.size).toBe(0);
    });
});

describe('pausable groups', () => {
    it('holds effect re-runs while paused and runs them once on resume', () => {
        const source = signal(0);
        const seen: number[] = [];
        let group!: ReturnType<typeof pausable<void>>;
        const stop = effectRoot(() => {
            group = pausable(() => {
                syncEffect(() => {
                    seen.push(source.get());
                });
            });
        });

        group.pause();
        source.set(1);
        flushSync();
        source.set(2);
        flushSync();
        expect(seen).toEqual([0]);

        group.resume();
        flushSync();
        expect(seen).toEqual([0, 2]);
        stop();
    });

    it('freezes effects created later inside the group, and nested groups', () => {
        const open = signal(false);
        const source = signal('a');
        const seen: string[] = [];
        let outer!: ReturnType<typeof pausable<void>>;
        const stop = effectRoot(() => {
            outer = pausable(() => {
                syncEffect(() => {
                    if (!open.get()) return;
                    pausable(() =>
                        syncEffect(() => {
                            seen.push(source.get());
                        }),
                    );
                });
            });
        });
        open.set(true);
        flushSync();
        expect(seen).toEqual(['a']);

        outer.pause();
        source.set('b');
        flushSync();
        expect(seen).toEqual(['a']);

        outer.resume();
        flushSync();
        expect(seen).toEqual(['a', 'b']);
        stop();
    });

    it('tells pause hooks when the enclosing group pauses and resumes', () => {
        const calls: boolean[] = [];
        let group!: ReturnType<typeof pausable<void>>;
        const stop = effectRoot(() => {
            group = pausable(() => onPause((p) => calls.push(p)));
        });

        group.pause();
        group.pause();
        group.resume();
        stop();
        group.pause();

        expect(calls).toEqual([true, false]);
    });
});
