import type { mountSvelte as MountSvelte } from './svelteMount';

export const mountSvelte: typeof MountSvelte = () => {
    throw new Error(
        'bodyEditor.component needs a bundler that resolves the "svelte" export condition; pass bodyEditor.render instead.',
    );
};
