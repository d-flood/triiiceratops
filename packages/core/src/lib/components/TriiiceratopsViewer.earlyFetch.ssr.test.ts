// @vitest-environment node

import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import TriiiceratopsViewer from './TriiiceratopsViewer.svelte';
import { viewerShell } from '../framework/shell.js';

describe('TriiiceratopsViewer on the server', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('renders its shell without a preload when registration is deferred', () => {
        const { body, head } = render(TriiiceratopsViewer, {
            props: {
                autoRegister: false,
                manifestId: 'https://example.org/manifest',
            },
        });
        expect(body).toContain(viewerShell());
        expect(body).not.toContain('<style');
        expect(body).toContain('manifest-id="https://example.org/manifest"');
        expect(head).not.toContain('rel="preload"');
    });

    it('fetches nothing for a known manifest id', () => {
        const mockFetch = vi.fn();
        vi.stubGlobal('fetch', mockFetch);

        const { body } = render(TriiiceratopsViewer, {
            props: {
                manifestId: 'https://example.org/iiif/book/manifest',
                theme: 'dark',
            },
        });

        expect(body).toContain('triiiceratops-viewer');
        expect(body).toContain(
            'manifest-id="https://example.org/iiif/book/manifest"',
        );
        expect(body).toContain('theme="dark"');
        expect(body).toContain(viewerShell('dark'));
        expect(mockFetch).not.toHaveBeenCalled();
    });
});
