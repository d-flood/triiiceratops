import { afterEach, expect, it, vi } from 'vitest';

import { SearchPanel } from '../views/SearchPanel';
import { flushSync, mountTestView } from '../test/utils/mountTestView';
import { ViewerState } from '../state/viewer.svelte';

let mounted: (() => void) | undefined;

afterEach(async () => {
    if (mounted) mounted();
    mounted = undefined;
    document.body.innerHTML = '';
});

it('searches what a host form reset leaves in the field', async () => {
    const viewerState = new ViewerState();
    viewerState.showSearchPanel = true;
    const search = vi.spyOn(viewerState, 'search').mockResolvedValue(undefined);
    const form = document.body.appendChild(document.createElement('form'));
    mounted = mountTestView(form, viewerState, () => SearchPanel());
    const input = form.querySelector('input')!;

    input.value = 'needle';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    form.reset();
    await Promise.resolve();
    flushSync();
    input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );

    expect(input.value).toBe('');
    expect(search).toHaveBeenCalledWith('');
});
