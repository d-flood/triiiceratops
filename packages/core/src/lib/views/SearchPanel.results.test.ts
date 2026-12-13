import { afterEach, describe, expect, it, vi } from 'vitest';

import { SearchPanel } from './SearchPanel';
import { flushSync } from '../reactive';
import { mountTestView } from '../test/utils/mountTestView';
import { manifestsState } from '../state/manifests';
import { ViewerState } from '../state/viewer';
import { manifestV2WithSearch } from '../test/fixtures/manifests';

const hits = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
        type: 'hit' as const,
        before: 'a ',
        match: `term${i}`,
        after: ' b',
    }));

async function setup() {
    const json = structuredClone(manifestV2WithSearch) as any;
    json['@id'] = `http://example.org/manifest/results-${Math.random()}`;
    const vs = new ViewerState();
    await vs.setManifestData(json['@id'], json);
    vs.setSearchProvider(async () => [
        { canvasIndex: 0, canvasLabel: 'Page 1', hits: hits(4) },
    ]);
    vs.showSearchPanel = true;
    const unmount = mountTestView(document.body, vs, () => SearchPanel());
    return { vs, manifestId: json['@id'] as string, unmount };
}

describe('SearchPanel results', () => {
    let cleanup: (() => void) | null = null;

    afterEach(() => {
        cleanup?.();
        cleanup = null;
        document.body.innerHTML = '';
        vi.restoreAllMocks();
    });

    it('keeps the show-more button and its focus when toggled', async () => {
        const { vs, manifestId, unmount } = await setup();
        cleanup = () => {
            unmount();
            manifestsState.clearManifest(manifestId);
        };
        await vs.search('term');
        flushSync();

        const button = document.querySelector<HTMLButtonElement>('.show-more')!;
        expect(button.textContent).toContain('+2 more');
        button.focus();
        button.click();
        flushSync();

        expect(document.querySelector('.show-more')).toBe(button);
        expect(document.activeElement).toBe(button);
        expect(button.textContent).toContain('Show less');
    });

    it('marks the current canvas on its group button', async () => {
        const { vs, manifestId, unmount } = await setup();
        cleanup = () => {
            unmount();
            manifestsState.clearManifest(manifestId);
        };
        await vs.search('term');
        flushSync();

        const header =
            document.querySelector<HTMLButtonElement>('.group-header')!;
        expect(header).toBeInstanceOf(HTMLButtonElement);
        expect(header.getAttribute('aria-current')).toBe('true');

        vs.setCanvas('http://example.org/canvas/2');
        flushSync();
        expect(header.hasAttribute('aria-current')).toBe(false);
    });

    it('scrolls the current canvas result into view when a search completes', async () => {
        const scroll = vi.fn();
        Element.prototype.scrollIntoView = scroll;
        const { vs, manifestId, unmount } = await setup();
        cleanup = () => {
            unmount();
            manifestsState.clearManifest(manifestId);
        };

        await vs.search('term');
        flushSync();

        const targets = scroll.mock.contexts as Element[];
        expect(
            targets.some((el) => el.getAttribute('data-canvas-index') === '0'),
        ).toBe(true);
    });
});
