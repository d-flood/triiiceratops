import type { CanvasRegion } from './contentState';
import { getResourceId } from './iiifIds';
import { parseIiifTime, type IiifTemporalFragment } from './iiifTime';

export { parseIiifTime } from './iiifTime';

export type IiifTargetBounds = [number, number, number, number];

/**
 * An `xywh` fragment as the `{x, y, width, height}` shape every consumer of a
 * region holds it in. `null` passes through so a target that named no region
 * needs no branch of its own at the call site.
 */
export function toCanvasRegion(
    xywh: IiifTargetBounds | null | undefined,
): CanvasRegion | null {
    return xywh
        ? { x: xywh[0], y: xywh[1], width: xywh[2], height: xywh[3] }
        : null;
}

export type NormalizedIiifTarget = {
    raw: unknown;
    targetId: string | null;
    canvasId: string | null;
    selectors: any[];
    xywh: IiifTargetBounds | null;
};

type TargetDimensions = { width: number; height: number };

/**
 * `percent:` bounds resolve only against `dimensions`, and are `null` without
 * them.
 */
export function parseIiifXywh(
    value: string,
    dimensions?: TargetDimensions,
): IiifTargetBounds | null {
    if (!value) return null;

    const match = value.match(
        /xywh=(pixel:|percent:)?([\d.]+),([\d.]+),([\d.]+),([\d.]+)/,
    );
    if (!match) {
        return null;
    }

    const [x, y, w, h] = match.slice(2).map(Number);
    if (match[1] !== 'percent:') {
        return [x, y, w, h];
    }
    if (!dimensions) {
        return null;
    }

    const { width, height } = dimensions;
    return [
        (x / 100) * width,
        (y / 100) * height,
        (w / 100) * width,
        (h / 100) * height,
    ];
}

/**
 * The media time a IIIF selector names: a `PointSelector`'s numeric `t` — the
 * spelling the `start` property uses in Cookbook 0015 — or a
 * `FragmentSelector`'s `t=` value. A point has no extent, so a `PointSelector`
 * never yields an `endSeconds`.
 */
export function parseIiifSelectorTime(
    selector: unknown,
): IiifTemporalFragment | null {
    if (!selector || typeof selector !== 'object') return null;

    const record = selector as { type?: unknown; t?: unknown; value?: unknown };
    if (
        record.type === 'PointSelector' &&
        typeof record.t === 'number' &&
        Number.isFinite(record.t)
    ) {
        return { seconds: record.t };
    }

    return typeof record.value === 'string'
        ? parseIiifTime(record.value)
        : null;
}

export function getIiifCanvasId(targetId: string): string | null {
    const [canvasId] = targetId.split('#');
    return canvasId || null;
}

export function extractIiifTargetId(target: unknown): string | null {
    if (!target) return null;

    if (typeof target === 'string') {
        return target;
    }

    if (Array.isArray(target)) {
        for (const item of target) {
            const targetId = extractIiifTargetId(item);
            if (targetId) {
                return targetId;
            }
        }
        return null;
    }

    if (typeof target !== 'object') {
        return null;
    }

    const record = target as Record<string, any>;
    const id = getResourceId(record);
    if (typeof id === 'string') {
        return id;
    }

    if (record.source) {
        return extractIiifTargetId(record.source);
    }

    return null;
}

function normalizeIiifSelectors(selector: unknown): any[] {
    if (!selector) return [];

    if (Array.isArray(selector)) {
        return selector.flatMap((item) => normalizeIiifSelectors(item));
    }

    if (typeof selector !== 'object') {
        return [];
    }

    const record = selector as Record<string, any>;
    if (record.item) {
        return normalizeIiifSelectors(record.item);
    }

    return [record];
}

function findSelectorXywh(
    selectors: any[],
    dimensions?: TargetDimensions,
): IiifTargetBounds | null {
    const preferredSelector = selectors.find(
        (selector) =>
            selector?.type === 'FragmentSelector' &&
            typeof selector?.value === 'string' &&
            selector.value.includes('xywh='),
    );
    if (preferredSelector) {
        return parseIiifXywh(preferredSelector.value, dimensions);
    }

    const fallbackSelector = selectors.find(
        (selector) =>
            typeof selector?.value === 'string' &&
            selector.value.includes('xywh='),
    );

    return fallbackSelector
        ? parseIiifXywh(fallbackSelector.value, dimensions)
        : null;
}

export function normalizeIiifTargets(
    target: unknown,
    dimensions?: TargetDimensions,
): NormalizedIiifTarget[] {
    if (!target) return [];

    if (Array.isArray(target)) {
        return target.flatMap((item) => normalizeIiifTargets(item, dimensions));
    }

    const targetId = extractIiifTargetId(target);
    const selectors =
        typeof target === 'object' && target && 'selector' in target
            ? normalizeIiifSelectors((target as Record<string, any>).selector)
            : [];
    const xywh =
        findSelectorXywh(selectors, dimensions) ||
        (targetId ? parseIiifXywh(targetId, dimensions) : null);

    return [
        {
            raw: target,
            targetId,
            canvasId: targetId ? getIiifCanvasId(targetId) : null,
            selectors,
            xywh,
        },
    ];
}
