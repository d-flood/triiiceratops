// @vitest-environment node

import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';

import Icon from './Icon.svelte';
import { icons } from '../generated/icons';

describe('Icon on the server', () => {
    it('emits the glyph path in the markup', () => {
        const { body } = render(Icon, {
            props: { name: 'Info', weight: 'bold' },
        });

        expect(body.match(/<path\b/g)).toHaveLength(1);
        expect(body).toContain(`<path d="${icons.bold.Info}"`);
    });

    it('emits the regular path for a weight not generated', () => {
        const { body } = render(Icon, { props: { name: 'X', weight: 'bold' } });

        expect(body).toContain(`<path d="${icons.regular.X}"`);
    });
});
