import { readFileSync } from 'node:fs';

import { expect, type Locator } from '@playwright/test';

import { PAIRINGS } from '../../../../../packages/core/scripts/check-contrast';

export type Rgba = [number, number, number, number];

type Token = {
    name: string;
    category: string;
    themeConfigKey: string | null;
};

export const TOKENS = (
    JSON.parse(
        readFileSync(
            new URL(
                '../../../../../api-reports/css-tokens.json',
                import.meta.url,
            ),
            'utf8',
        ),
    ) as { tokens: Token[] }
).tokens;

const WHITE: Rgba = [255, 255, 255, 1];
const VIEWER_BG = '--tri-viewer-bg';

/** Runs in the page: the browser resolves `var()`, `color-mix()` and the host's own variables. */
function resolve(root: Element, colours: string[]): (Rgba | null)[] {
    const context = document
        .createElement('canvas')
        .getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('no 2d canvas');
    const holder = document.createElement('span');
    // Undisplayed: a rendered element would report the start of a colour transition.
    holder.style.display = 'none';
    const probe = holder.appendChild(document.createElement('span'));
    root.append(holder);

    const computed = (colour: string, inherited: string): string => {
        holder.style.color = inherited;
        probe.style.color = '';
        probe.style.color = colour;
        return probe.style.color ? getComputedStyle(probe).color : inherited;
    };

    const resolved = colours.map((colour): Rgba | null => {
        const painted = computed(colour, 'rgb(1, 2, 3)');
        // A colour the browser cannot resolve leaves the inherited one showing.
        if (painted !== computed(colour, 'rgb(3, 2, 1)')) return null;

        // A canvas keeps its previous fill when it cannot parse the new one.
        context.fillStyle = '#000';
        context.fillStyle = painted;
        const parsed = context.fillStyle;
        context.fillStyle = '#fff';
        context.fillStyle = painted;
        if (context.fillStyle !== parsed) {
            throw new Error(`canvas cannot parse ${colour}: ${painted}`);
        }

        context.clearRect(0, 0, 1, 1);
        context.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
    });

    holder.remove();
    return resolved;
}

export function resolved(
    viewer: Locator,
    colours: string[],
): Promise<(Rgba | null)[]> {
    return viewer.locator('.viewer-root').evaluate(resolve, colours);
}

function over(top: Rgba, under: Rgba): Rgba {
    const mix = (at: number) => top[at] * top[3] + under[at] * (1 - top[3]);
    return [mix(0), mix(1), mix(2), 1];
}

function luminance(colour: Rgba): number {
    const [r, g, b] = colour.slice(0, 3).map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg: Rgba, bg: Rgba): number {
    const [a, b] = [luminance(fg), luminance(bg)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function css(colour: Rgba | null): string {
    return colour
        ? `rgb(${colour
              .slice(0, 3)
              .map((channel) => Math.round(channel))
              .join(' ')})`
        : 'unresolved';
}

export async function tokenFailures(viewer: Locator): Promise<string[]> {
    const names = [
        ...new Set([VIEWER_BG, ...PAIRINGS.flatMap(({ fg, bg }) => [fg, bg])]),
    ];
    const colours = await resolved(
        viewer,
        names.map((name) => `var(${name})`),
    );
    const read = (name: string) => colours[names.indexOf(name)];
    const stage = read(VIEWER_BG);
    const ground = over(stage ?? WHITE, WHITE);

    return PAIRINGS.flatMap(({ fg, bg, min }) => {
        const surface = read(bg);
        // The stage is already the ground: laying it over itself would darken a translucent one twice.
        const under =
            bg === VIEWER_BG
                ? stage && ground
                : surface && over(surface, ground);
        const ink = read(fg);
        const text = ink && under && over(ink, under);
        const ratio = text && under ? contrast(text, under) : null;
        return ratio !== null && ratio >= min
            ? []
            : [
                  `  ${fg} on ${bg}: ${ratio?.toFixed(2) ?? 'unresolved'} (needs ${min}) — fg ${css(text)}, bg ${css(under)}`,
              ];
    });
}

export async function expectTokensPass(
    viewer: Locator,
    state: string,
): Promise<void> {
    const failures = await tokenFailures(viewer);
    expect
        .soft(
            failures.length,
            `${state}: token pairings below WCAG AA\n${failures.join('\n')}`,
        )
        .toBe(0);
}
