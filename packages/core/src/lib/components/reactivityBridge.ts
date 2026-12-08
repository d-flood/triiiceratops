import { createSubscriber } from 'svelte/reactivity';

import { VIEWER_READ_HOOK } from '../types/viewerElement.js';

type WatchSource = (source: object, onChange: () => void) => () => void;
/** An engine's `setReadHook`. */
export type ReadHookInstaller = (hook: (source: object) => void) => WatchSource;

const bridged = new WeakSet<ReadHookInstaller>();

/** Makes every read from `install`'s engine reactive in Svelte markup or a `$derived`. */
export function bridgeReactivity(install: ReadHookInstaller | undefined): void {
    if (!install || bridged.has(install)) return;
    bridged.add(install);
    const subscribers = new WeakMap<object, () => void>();
    const watch = install((source) => {
        let subscribe = subscribers.get(source);
        if (!subscribe) {
            subscribe = createSubscriber((update) => watch(source, update));
            subscribers.set(source, subscribe);
        }
        subscribe();
    });
}

/** The read-hook installer of the core that defined `elementCtor`. */
export function readHookOf(
    elementCtor: CustomElementConstructor | undefined,
): ReadHookInstaller | undefined {
    return (
        elementCtor as Partial<Record<symbol, ReadHookInstaller>> | undefined
    )?.[VIEWER_READ_HOOK];
}
