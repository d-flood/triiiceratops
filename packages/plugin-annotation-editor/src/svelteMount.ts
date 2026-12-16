import { mount, unmount, type Component } from 'svelte';

import type { AnnotationBodyEditorApi } from './types';

export function mountSvelte(
    component: Component<{ api: AnnotationBodyEditorApi }>,
    target: HTMLElement,
    api: AnnotationBodyEditorApi,
): () => void {
    const instance = mount(component, { target, props: { api } });
    return () => void unmount(instance);
}
