import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import Select from './Select.svelte';

// One root element, as a raw snippet requires; Select reads every <option> under it.
const options = createRawSnippet(() => ({
    render: () =>
        '<optgroup label="Sizes"><option value="s">Small</option>' +
        '<option value="m" disabled>Medium</option>' +
        '<option value="l">Large</option></optgroup>',
}));

beforeAll(() => {
    // jsdom implements neither the popover API nor scrollIntoView.
    HTMLElement.prototype.showPopover ??= function () {};
    HTMLElement.prototype.hidePopover ??= function () {};
    Element.prototype.scrollIntoView ??= function () {};
});

let app: Record<string, unknown> | undefined;
afterEach(() => {
    if (app) unmount(app);
    app = undefined;
    document.body.replaceChildren();
});

const press = (el: Element, key: string) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    flushSync();
};

describe('Select', () => {
    it('drives its listbox from the combobox through aria-activedescendant', () => {
        const changes: string[] = [];
        const target = document.body.appendChild(document.createElement('div'));
        app = mount(Select, {
            target,
            props: {
                value: 's',
                'aria-label': 'Size',
                children: options,
                onchange: (e: Event) =>
                    changes.push((e.currentTarget as HTMLSelectElement).value),
            },
        });
        flushSync();

        const combobox = target.querySelector('[role="combobox"]')!;
        const opts = [...target.querySelectorAll('[role="option"]')];
        expect(opts.map((o) => o.textContent?.trim())).toEqual([
            'Small',
            'Medium',
            'Large',
        ]);
        expect(opts.some((o) => o.hasAttribute('tabindex'))).toBe(false);

        press(combobox, 'ArrowDown');
        expect(combobox.getAttribute('aria-expanded')).toBe('true');
        expect(combobox.getAttribute('aria-activedescendant')).toBe(opts[0].id);

        press(combobox, 'ArrowDown');
        expect(combobox.getAttribute('aria-activedescendant')).toBe(opts[2].id);

        press(combobox, 'Enter');
        expect(changes).toEqual(['l']);
        expect(combobox.getAttribute('aria-expanded')).toBe('false');
        expect(combobox.hasAttribute('aria-activedescendant')).toBe(false);
    });
});
