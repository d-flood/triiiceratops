import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';

import Icon from './Icon.svelte';
import { icons } from '../generated/icons';

let mounted: ReturnType<typeof mount> | null = null;

function render(props: ComponentProps<typeof Icon>) {
    mounted = mount(Icon, { target: document.body, props });
    flushSync();
    return document.body.querySelector('svg')!;
}

afterEach(async () => {
    if (mounted) {
        await unmount(mounted);
        mounted = null;
    }
    document.body.innerHTML = '';
});

describe('Icon', () => {
    it('renders the regular glyph as one path', () => {
        const svg = render({ name: 'CaretDown' });

        expect(svg.children).toHaveLength(1);
        expect(svg.firstElementChild?.tagName.toLowerCase()).toBe('path');
        expect(svg.querySelector('path')?.getAttribute('d')).toBe(
            icons.regular.CaretDown,
        );
    });

    it('renders the bold glyph when one is generated', () => {
        const svg = render({ name: 'Info', weight: 'bold' });

        expect(icons.bold.Info).toBeDefined();
        expect(icons.bold.Info).not.toBe(icons.regular.Info);
        expect(svg.querySelector('path')?.getAttribute('d')).toBe(
            icons.bold.Info,
        );
    });

    it('falls back to the regular glyph for a weight not generated', () => {
        const svg = render({ name: 'X', weight: 'bold' });

        expect(icons.bold.X).toBeUndefined();
        expect(svg.querySelector('path')?.getAttribute('d')).toBe(
            icons.regular.X,
        );
    });

    it('is hidden from assistive technology without a label', () => {
        const svg = render({ name: 'X', size: 16, class: 'glyph' });

        expect(svg.getAttribute('aria-hidden')).toBe('true');
        expect(svg.hasAttribute('role')).toBe(false);
        expect(svg.getAttribute('width')).toBe('16');
        expect(svg.getAttribute('height')).toBe('16');
        expect(svg.getAttribute('fill')).toBe('currentColor');
        expect(svg.getAttribute('class')).toBe('glyph');
    });

    it('is a named image with a label, filled with its color', () => {
        const svg = render({ name: 'X', label: 'Close', color: 'red' });

        expect(svg.getAttribute('role')).toBe('img');
        expect(svg.getAttribute('aria-label')).toBe('Close');
        expect(svg.hasAttribute('aria-hidden')).toBe(false);
        expect(svg.getAttribute('fill')).toBe('red');
    });
});
