import { afterEach, beforeAll, expect, it } from 'vitest';

import { createPluginStyleService } from '../plugin/styleService';
import {
    defineRealViewerElement,
    VIEWER_TAG,
} from '../test/utils/realViewerElement';

beforeAll(() => {
    defineRealViewerElement();
});

afterEach(() => {
    document.head.querySelector('meta[property="csp-nonce"]')?.remove();
});

const shadowOf = () => document.createElement(VIEWER_TAG).shadowRoot!;

it('shares one adopted sheet across viewers', () => {
    const [a, b] = [shadowOf(), shadowOf()];

    expect(a.adoptedStyleSheets).toHaveLength(1);
    expect(a.adoptedStyleSheets[0]).toBe(b.adoptedStyleSheets[0]);
    expect(a.querySelector('style')).toBeNull();
});

it('keeps core ahead of plugin styles when the host publishes a CSP nonce', () => {
    const meta = document.head.appendChild(document.createElement('meta'));
    meta.setAttribute('property', 'csp-nonce');
    meta.setAttribute('content', 'n0nce');

    const root = shadowOf();
    createPluginStyleService(root, 'plugin').install('.p{}', 'x');
    const [core, plugin, ...rest] = root.querySelectorAll('style');

    expect(root.adoptedStyleSheets).toHaveLength(0);
    expect(rest).toHaveLength(0);
    expect(core.nonce).toBe('n0nce');
    expect(core.textContent).toContain('.te-root{');
    expect(plugin.dataset.triiiceratopsPluginStyle).toBe('plugin:x');
});
