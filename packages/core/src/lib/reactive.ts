/**
 * Minimal push-pull reactive engine (signals, lazy glitch-free computeds,
 * microtask-batched effects, disposable scopes, and tracked collections).
 */

type Cleanup = () => void;

interface Source {
    v: number;
    s: Set<Subscriber>;
    r?(): void;
    /** First subscriber arrived. */
    on?(): void;
    /** Last subscriber left. */
    off?(): void;
}

interface Subscriber {
    d: Map<Source, number>;
    st: number;
    n(dirty: boolean): void;
}

let activeSub: Subscriber | null = null;
let activeScope: Cleanup[] | null = null;
let batchDepth = 0;
let flushScheduled = false;
let flushing = false;
const pending = new Set<EffectNode>();
const afterQueue: Array<() => void> = [];
let engineDepth = 0;
let activeGroup: PauseGroup | null = null;

interface PauseGroup {
    paused: boolean;
    parent: PauseGroup | null;
    held: Set<EffectNode>;
    hooks: Set<(paused: boolean) => void>;
}

function heldBy(g: PauseGroup | null): PauseGroup | null {
    while (g && !g.paused) g = g.parent;
    return g;
}
let readHook: ((source: object) => void) | null = null;

function link(src: Source, sub: Subscriber): void {
    if (src.s.has(sub)) return;
    src.s.add(sub);
    if (src.s.size === 1) src.on?.();
}

function unlink(src: Source, sub: Subscriber): void {
    if (src.s.delete(sub) && src.s.size === 0) src.off?.();
}

function track(src: Source): void {
    if (!activeSub) {
        // Only reads from outside the engine reach a host framework, so the viewer's own work never subscribes it.
        if (readHook && engineDepth === 0) readHook(src);
        return;
    }
    // An unobserved computed records versions but stays unlinked, so nothing retains it.
    if (!(activeSub instanceof Computed) || activeSub.s.size)
        link(src, activeSub);
    activeSub.d.set(src, src.v);
}

function clearDeps(sub: Subscriber): void {
    for (const dep of sub.d.keys()) unlink(dep, sub);
    sub.d.clear();
}

/** Re-runs `fn` as `sub`, unlinking only the deps it stopped reading. */
function retrack<T>(sub: Subscriber, scope: Cleanup[] | null, fn: () => T): T {
    const prev = sub.d;
    sub.d = new Map();
    try {
        return runWithSub(sub, scope, fn);
    } finally {
        for (const dep of prev.keys()) if (!sub.d.has(dep)) unlink(dep, sub);
    }
}

function depsChanged(sub: Subscriber): boolean {
    for (const [dep, ver] of sub.d) {
        dep.r?.();
        if (dep.v !== ver) return true;
    }
    return false;
}

function isStale(sub: Subscriber): boolean {
    if (sub.st === 1 && !depsChanged(sub)) sub.st = 0;
    return sub.st !== 0;
}

function runCleanups(list: Cleanup[]): void {
    const items = list.splice(0);
    for (let i = items.length - 1; i >= 0; i--) {
        try {
            items[i]();
        } catch {
            // Isolate cleanup failures.
        }
    }
}

function scheduleFlush(): void {
    if (flushScheduled || batchDepth > 0) return;
    flushScheduled = true;
    queueMicrotask(() => {
        flushScheduled = false;
        flushSync();
    });
}

export function flushSync(): void {
    if (flushing) return;
    flushing = true;
    engineDepth++;
    try {
        let guard = 0;
        while (pending.size > 0 || afterQueue.length > 0) {
            if (++guard > 1000) {
                pending.clear();
                afterQueue.length = 0;
                break;
            }
            if (pending.size > 0) {
                const run = [...pending];
                pending.clear();
                for (const eff of run) eff.run();
            } else {
                for (const fn of afterQueue.splice(0)) fn();
            }
        }
    } finally {
        flushing = false;
        engineDepth--;
    }
}

/** Runs `fn` once every pending effect has, i.e. after this flush's DOM writes. */
export function afterFlush(fn: () => void): void {
    afterQueue.push(fn);
    scheduleFlush();
}

export function batch<T>(fn: () => T): T {
    batchDepth++;
    try {
        return fn();
    } finally {
        if (--batchDepth === 0 && (pending.size > 0 || afterQueue.length > 0))
            scheduleFlush();
    }
}

export const untrack = <T>(fn: () => T): T => runWithSub(null, activeScope, fn);

export function onCleanup(fn: Cleanup): void {
    activeScope?.push(fn);
}

export function effectRoot(fn: () => void): Cleanup {
    const scope: Cleanup[] = [];
    runWithSub(null, scope, fn);
    return () => runCleanups(scope);
}

export class Signal<T> implements Source {
    v = 0;
    s = new Set<Subscriber>();
    #val: T;

    constructor(initial: T) {
        this.#val = initial;
    }

    get(): T {
        track(this);
        return this.#val;
    }

    peek(): T {
        return this.#val;
    }

    set(next: T): void {
        if (Object.is(this.#val, next)) return;
        this.#val = next;
        this.v++;
        for (const sub of [...this.s]) sub.n(true);
    }
}

export const signal = <T>(initial: T): Signal<T> => new Signal(initial);

function runWithSub<T>(
    sub: Subscriber | null,
    scope: Cleanup[] | null,
    fn: () => T,
): T {
    const prevSub = activeSub;
    const prevScope = activeScope;
    activeSub = sub;
    activeScope = scope;
    engineDepth++;
    try {
        return fn();
    } finally {
        activeSub = prevSub;
        activeScope = prevScope;
        engineDepth--;
    }
}

/**
 * Lets a host framework track reads its own code makes (markup, deriveds).
 * Returns the function that watches one of the reported sources for changes.
 */
export function setReadHook(
    hook: ((source: object) => void) | null,
): (source: object, onChange: () => void) => Cleanup {
    readHook = hook;
    return watchSource;
}

function watchSource(source: object, onChange: () => void): Cleanup {
    let first = true;
    return effectRoot(() =>
        syncEffect(() => {
            (source as { get(): unknown }).get();
            if (first) first = false;
            else onChange();
        }),
    );
}

export class Computed<T> implements Source, Subscriber {
    v = 0;
    s = new Set<Subscriber>();
    d = new Map<Source, number>();
    st = 2;
    #val!: T;
    #has = false;
    #fn: () => T;

    constructor(fn: () => T) {
        this.#fn = fn;
    }

    n(dirty: boolean): void {
        const next = dirty ? 2 : 1;
        if (this.st < next) {
            this.st = next;
            for (const sub of [...this.s]) sub.n(false);
        }
    }

    on(): void {
        for (const dep of this.d.keys()) link(dep, this);
    }

    off(): void {
        for (const dep of this.d.keys()) unlink(dep, this);
    }

    r(): void {
        // Unwatched computeds receive no notifications, so verify by version.
        if (this.st === 0 && this.s.size === 0) this.st = 1;
        if (!isStale(this)) return;
        const next = retrack(this, null, this.#fn);
        this.st = 0;
        if (!this.#has || !Object.is(this.#val, next)) {
            this.#val = next;
            this.#has = true;
            this.v++;
        }
    }

    get(): T {
        this.r();
        track(this);
        return this.#val;
    }

    peek(): T {
        return untrack(() => this.get());
    }
}

export const computed = <T>(fn: () => T): Computed<T> => new Computed(fn);

class EffectNode implements Subscriber {
    d = new Map<Source, number>();
    st = 2;
    #g = activeGroup;
    #dead = false;
    #init = false;
    #scope: Cleanup[] = [];
    #fn: () => void | Cleanup;

    constructor(fn: () => void | Cleanup) {
        this.#fn = fn;
    }

    n(dirty: boolean): void {
        if (this.#dead) return;
        const next = dirty ? 2 : 1;
        if (this.st < next) this.st = next;
        pending.add(this);
        scheduleFlush();
    }

    run(): void {
        if (this.#dead || (this.#init && !isStale(this))) return;
        const held = heldBy(this.#g);
        if (held) {
            held.held.add(this);
            return;
        }
        runCleanups(this.#scope);
        this.st = 0;
        this.#init = true;

        const prev = activeGroup;
        activeGroup = this.#g;
        try {
            const ret = retrack(this, this.#scope, this.#fn);
            if (typeof ret === 'function') this.#scope.push(ret);
        } finally {
            activeGroup = prev;
        }
    }

    dispose(): void {
        if (this.#dead) return;
        this.#dead = true;
        pending.delete(this);
        clearDeps(this);
        runCleanups(this.#scope);
    }
}

function makeEffect(fn: () => void | Cleanup, sync: boolean): Cleanup {
    const node = new EffectNode(fn);
    const dispose = () => node.dispose();
    activeScope?.push(dispose);
    if (sync) node.run();
    else node.n(true);
    return dispose;
}

export interface Pausable<T> {
    value: T;
    pause(): void;
    resume(): void;
}

/**
 * Runs `fn` so every effect it creates, then or later, can be frozen together:
 * while paused they hold their re-runs, and run once on resume.
 */
export function pausable<T>(fn: () => T): Pausable<T> {
    const g: PauseGroup = {
        paused: false,
        parent: activeGroup,
        held: new Set(),
        hooks: new Set(),
    };
    const prev = activeGroup;
    activeGroup = g;
    let value: T;
    try {
        value = fn();
    } finally {
        activeGroup = prev;
    }
    return {
        value,
        pause() {
            if (g.paused) return;
            g.paused = true;
            for (const hook of [...g.hooks]) hook(true);
        },
        resume() {
            if (!g.paused) return;
            g.paused = false;
            for (const hook of [...g.hooks]) hook(false);
            for (const e of g.held) pending.add(e);
            g.held.clear();
            scheduleFlush();
        },
    };
}

/** Calls `fn(true)` when the enclosing pausable group pauses and `fn(false)` when it resumes. */
export function onPause(fn: (paused: boolean) => void): void {
    const g = activeGroup;
    if (!g) return;
    g.hooks.add(fn);
    onCleanup(() => g.hooks.delete(fn));
}

export const effect = (fn: () => void | Cleanup): Cleanup =>
    makeEffect(fn, false);
export const syncEffect = (fn: () => void | Cleanup): Cleanup =>
    makeEffect(fn, true);

const verMap = new WeakMap<object, Signal<number>>();

function wrapReads(
    proto: Record<PropertyKey, any>,
    base: Record<PropertyKey, any>,
    keys: PropertyKey[],
): void {
    Object.defineProperty(proto, 'size', {
        get(this: any) {
            verMap.get(this)?.get();
            return Reflect.get(base, 'size', this);
        },
    });
    for (const k of keys) {
        const orig = base[k];
        proto[k] = function (this: any, ...args: unknown[]) {
            verMap.get(this)?.get();
            return orig.apply(this, args);
        };
    }
}

export class TrackedSet<T> extends Set<T> {
    constructor(values?: Iterable<T> | null) {
        super();
        verMap.set(this, signal(0));
        if (values) for (const v of values) super.add(v);
    }

    #bump(): void {
        const s = verMap.get(this);
        if (s) s.set(s.peek() + 1);
    }

    override add(value: T): this {
        if (!super.has(value)) {
            super.add(value);
            this.#bump();
        }
        return this;
    }

    override delete(value: T): boolean {
        const ok = super.delete(value);
        if (ok) this.#bump();
        return ok;
    }

    override clear(): void {
        if (super.size > 0) {
            super.clear();
            this.#bump();
        }
    }
}
wrapReads(TrackedSet.prototype, Set.prototype, [
    'has',
    'keys',
    'values',
    'entries',
    'forEach',
    Symbol.iterator,
]);

export class TrackedMap<K, V> extends Map<K, V> {
    constructor(entries?: Iterable<readonly [K, V]> | null) {
        super();
        verMap.set(this, signal(0));
        if (entries) for (const [k, v] of entries) super.set(k, v);
    }

    #bump(): void {
        const s = verMap.get(this);
        if (s) s.set(s.peek() + 1);
    }

    override set(key: K, value: V): this {
        const had = super.has(key);
        const prev = super.get(key);
        super.set(key, value);
        if (!had || !Object.is(prev, value)) this.#bump();
        return this;
    }

    override delete(key: K): boolean {
        const ok = super.delete(key);
        if (ok) this.#bump();
        return ok;
    }

    override clear(): void {
        if (super.size > 0) {
            super.clear();
            this.#bump();
        }
    }
}
wrapReads(TrackedMap.prototype, Map.prototype, [
    'has',
    'get',
    'keys',
    'values',
    'entries',
    'forEach',
    Symbol.iterator,
]);

const signalBags = new WeakMap<object, Record<string, Signal<unknown>>>();
const ctxStack: Map<unknown, unknown>[] = [];

export const withContext = <T>(fn: () => T): T =>
    runWithContext(new Map(captureContext()), fn);

export const setCtx = (key: unknown, value: unknown): void => {
    ctxStack[ctxStack.length - 1]?.set(key, value);
};

export const getCtx = <T>(key: unknown): T | undefined =>
    ctxStack[ctxStack.length - 1]?.get(key) as T | undefined;

export const captureContext = (): Map<unknown, unknown> | undefined =>
    ctxStack[ctxStack.length - 1];

export function runWithContext<T>(
    ctx: Map<unknown, unknown> | undefined,
    fn: () => T,
): T {
    if (!ctx) return fn();
    ctxStack.push(ctx);
    try {
        return fn();
    } finally {
        ctxStack.pop();
    }
}

export function defineSignalProps(
    proto: object,
    defaults: Record<string, unknown>,
): void {
    for (const key in defaults) {
        const def = defaults[key];
        const init =
            typeof def === 'function' ? (def as () => unknown) : () => def;
        const sig = (obj: object) => {
            let bag = signalBags.get(obj);
            if (!bag) signalBags.set(obj, (bag = {}));
            return (bag[key] ??= signal(init()));
        };
        Object.defineProperty(proto, key, {
            enumerable: true,
            configurable: true,
            get(this: object) {
                return sig(this).get();
            },
            set(this: object, value: unknown) {
                sig(this).set(value);
            },
        });
    }
}
