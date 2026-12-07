import { afterEach, describe, expect, it } from 'vitest';
import {
    createTestViewerContext,
    flush,
    type TestViewerContext,
} from '@triiiceratops/plugin-sdk/testing';
import type { Selector } from '@triiiceratops/plugin-sdk';
import { h, mountView } from 'triiiceratops/ui';

import {
    fromSelector,
    panelAlert,
    panelField,
    pluginView,
    reactiveLocale,
} from './index';

function manualSelector<T>(initial: T) {
    let value = initial;
    const listeners = new Set<(v: T) => void>();
    const selector: Selector<T> = {
        get: () => value,
        subscribe(cb) {
            listeners.add(cb);
            return () => listeners.delete(cb);
        },
    };
    return {
        selector,
        listeners,
        set(next: T) {
            value = next;
            for (const cb of listeners) cb(next);
        },
    };
}

describe('plugin-kit', () => {
    let kit: TestViewerContext | null = null;
    let unmount: (() => void) | null = null;

    afterEach(() => {
        unmount?.();
        unmount = null;
        kit?.dispose();
        kit = null;
        document.body.innerHTML = '';
    });

    it('fromSelector tracks changes and unsubscribes on unmount', async () => {
        const source = manualSelector('a');
        let el!: HTMLElement;
        unmount = mountView(document.body, () => {
            const value = fromSelector(source.selector);
            return (el = h('span', null, value));
        });
        expect(el.textContent).toBe('a');

        source.set('b');
        await flush();
        expect(el.textContent).toBe('b');

        unmount();
        unmount = null;
        expect(source.listeners.size).toBe(0);
    });

    it('reactiveLocale re-renders on an active-locale change', async () => {
        kit = createTestViewerContext({
            catalog: { en: { hi: 'Hello' }, fr: { hi: 'Bonjour' } },
        });
        const { locale } = kit.context;
        let el!: HTMLElement;
        unmount = mountView(document.body, () => {
            const { t, current } = reactiveLocale(locale);
            return (el = h('span', null, () => `${current()}:${t('hi')}`));
        });
        expect(el.textContent).toBe('en:Hello');

        kit.locale.setLocale('fr');
        await flush();
        await flush();
        expect(el.textContent).toBe('fr:Bonjour');
    });

    it('pluginView installs styles per mount and releases them on unmount', () => {
        kit = createTestViewerContext();
        const view = pluginView(() => h('p', 'greeting', 'hi'), {
            STYLES: '.greeting{}',
            STYLE_ID: 'panel',
        });
        const container = document.createElement('div');
        const dispose = view.mount(container, kit.context);

        expect(container.querySelector('.greeting')?.textContent).toBe('hi');
        expect(kit.styles.installed).toEqual([
            { css: '.greeting{}', id: 'panel', released: false },
        ]);

        dispose();
        expect(container.childNodes).toHaveLength(0);
        expect(kit.styles.installed[0]!.released).toBe(true);
    });

    it('pluginView installs every stylesheet it is given', () => {
        kit = createTestViewerContext();
        const dispose = pluginView(
            () => 'hi',
            { STYLES: '.a{}', STYLE_ID: 'a' },
            { STYLES: '.b{}', STYLE_ID: 'b' },
        ).mount(document.createElement('div'), kit.context);

        expect(kit.styles.installed.map((sheet) => sheet.id)).toEqual([
            'a',
            'b',
        ]);
        dispose();
        expect(kit.styles.installed.every((sheet) => sheet.released)).toBe(
            true,
        );
    });

    it('panelField labels its control by id', () => {
        let field!: HTMLElement;
        unmount = mountView(document.body, () => {
            const input = h('input', { id: 'x' });
            return (field = panelField('x', () => 'Name', input));
        });
        const label = field.querySelector('label')!;
        expect(label.htmlFor).toBe('x');
        expect(label.textContent).toBe('Name');
        expect(field.querySelector('#x')).not.toBeNull();
    });

    it('panelAlert shows only while its message is non-empty', async () => {
        const source = manualSelector('');
        unmount = mountView(document.body, () => {
            const message = fromSelector(source.selector);
            return h(
                'div',
                null,
                panelAlert(message, 'error', { 'data-hook': true }),
            );
        });
        expect(document.querySelector('.tri-kit-alert')).toBeNull();

        source.set('Broken');
        await flush();
        const alert = document.querySelector('.tri-kit-alert')!;
        expect(alert.className).toBe('tri-kit-alert is-error');
        expect(alert.hasAttribute('data-hook')).toBe(true);
        expect(alert.textContent).toBe('Broken');
    });

    it('panelAlert without a variant renders the neutral alert', () => {
        unmount = mountView(document.body, () =>
            h(
                'div',
                null,
                panelAlert(() => 'Note'),
            ),
        );
        expect(document.querySelector('.tri-kit-alert')?.className).toBe(
            'tri-kit-alert',
        );
    });

    it('pluginView installs nothing without styles', () => {
        kit = createTestViewerContext();
        const container = document.createElement('div');
        const dispose = pluginView(() => 'hi').mount(container, kit.context);

        expect(container.textContent).toBe('hi');
        expect(kit.styles.installed).toEqual([]);
        dispose();
        expect(container.textContent).toBe('');
    });
});
