import { afterEach, describe, expect, it } from 'vitest';

import { flushSync, mountView, signal, uiNativeSelect } from './ui';

describe('uiNativeSelect', () => {
    let unmount: (() => void) | null = null;

    afterEach(() => {
        unmount?.();
        unmount = null;
    });

    it('renders disabled options and forwards attributes', () => {
        const value = signal('b');
        const disabledA = signal(true);
        let select!: HTMLSelectElement;
        unmount = mountView(
            document.body,
            () =>
                (select = uiNativeSelect({
                    id: 'pick',
                    'data-pick': true,
                    disabled: () => false,
                    value: () => value.get(),
                    options: () => [
                        { value: 'a', label: 'A', disabled: disabledA.get() },
                        { value: 'b', label: 'B' },
                    ],
                })),
        );

        expect(select.id).toBe('pick');
        expect(select.hasAttribute('data-pick')).toBe(true);
        expect(select.value).toBe('b');
        expect([...select.options].map((o) => o.disabled)).toEqual([
            true,
            false,
        ]);

        disabledA.set(false);
        value.set('a');
        flushSync();
        expect(select.value).toBe('a');
        expect(select.options[0]!.disabled).toBe(false);
    });
});
