import { flushSync } from '../../reactive.js';

/** Runs pending effects, then yields one microtask for follow-ups they queued. */
export async function tick(): Promise<void> {
    flushSync();
    await Promise.resolve();
}
