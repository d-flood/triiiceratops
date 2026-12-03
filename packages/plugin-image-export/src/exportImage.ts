import type { ViewerState } from 'triiiceratops';
import {
    applyImageAdjustments,
    buildRelativeSizeOptions,
    clampCompositeSize,
    composeImages,
    fetchExportImageBlob,
    getCanvasDisplayLayouts,
    getCanvasId,
    getCompositeImageAdjustments,
    getCompositeImagePlacement,
    getVisibleCanvasEntries,
    isUnsupportedCanvasFor,
    needsClientSideAdjustment,
    resolveAllCanvasImages,
    resolveExportSizeOptions,
    sanitizeFilenamePart,
    type ComposeImageEntry,
    type ExportSizeOption,
    type ResolvedCanvasImage,
} from 'triiiceratops/image-export';

export { isCrossOriginImageFailure } from 'triiiceratops/image-export';

export type ImageDownloadFormat = 'image/png' | 'image/jpeg';
export type ImageDownloadMode = 'composite' | 'single' | 'world';

export function buildImageDownloadFilename(
    canvasLabel: string,
    mode: ImageDownloadMode,
    format: ImageDownloadFormat,
    manifestLabel?: string | null,
): string {
    const extension = format === 'image/jpeg' ? 'jpg' : 'png';
    const base =
        [manifestLabel, canvasLabel]
            .map((part) => sanitizeFilenamePart(part ?? ''))
            .filter(Boolean)
            .join('-') || 'image';
    const suffix = mode === 'single' ? '' : `-${mode}`;
    return `${base}${suffix}.${extension}`;
}

type ExportOptions = {
    format?: ImageDownloadFormat;
    getSelectedChoice?: (canvasId: string) => string | undefined;
};

export function getImageHost(resolved: ResolvedCanvasImage): string | null {
    const source = resolved.serviceId ?? resolved.resourceId;
    if (!source) return null;
    try {
        return new URL(source).host || null;
    } catch {
        return null;
    }
}

export function getCanvasImageChoices(
    canvas: any,
    getSelectedChoice?: (canvasId: string) => string | undefined,
): ResolvedCanvasImage[] {
    return resolveAllCanvasImages(canvas, { getSelectedChoice });
}

export function resolveSingleImageSizeOptions(
    resolvedImage: ResolvedCanvasImage,
): Promise<ExportSizeOption[]> {
    return resolveExportSizeOptions(resolvedImage);
}

export function resolveCompositeCanvasSizeOptions(
    canvas: any,
    getSelectedChoice?: (canvasId: string) => string | undefined,
): ExportSizeOption[] {
    const resolvedImages = resolveAllCanvasImages(canvas, {
        getSelectedChoice,
    });
    const first = resolvedImages[0];
    if (!first?.canvasWidth || !first?.canvasHeight) return [];

    return buildRelativeSizeOptions(first.canvasWidth, first.canvasHeight);
}

export async function exportSingleImage(
    resolvedImage: ResolvedCanvasImage,
    sizeOption: ExportSizeOption,
): Promise<Blob> {
    // The option is passed whole: it carries `url` when the resolution is a
    // single canonical request, and only its dimensions when it is not (a
    // level0 tile tree's intermediate levels, which arrive as tiles).
    if (!needsClientSideAdjustment(resolvedImage)) {
        return fetchExportImageBlob(resolvedImage, sizeOption);
    }

    const { requestWidth, ...adjustments } = getCompositeImageAdjustments(
        resolvedImage,
        sizeOption,
    );
    const blob = await fetchExportImageBlob(
        resolvedImage,
        requestWidth === undefined ? {} : sizeOption,
    );
    return applyImageAdjustments(
        blob,
        adjustments,
        blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png',
    );
}

export async function exportCompositeCanvas(
    canvas: any,
    sizeOption: ExportSizeOption,
    options: ExportOptions = {},
): Promise<Blob> {
    const resolvedImages = resolveAllCanvasImages(canvas, {
        getSelectedChoice: options.getSelectedChoice,
    });
    const first = resolvedImages[0];
    if (!first) {
        throw new Error('No exportable image found for this canvas.');
    }

    const { canvasWidth, canvasHeight } = first;
    if (!canvasWidth || !canvasHeight) {
        throw new Error('Unable to determine canvas dimensions for export.');
    }

    const { width: pageWidth, height: pageHeight } = clampCompositeSize(
        sizeOption.width,
        sizeOption.height,
    );
    const scale = pageWidth / canvasWidth;

    const entries = await Promise.all(
        resolvedImages.map(async (resolved) =>
            buildComposeEntry(resolved, canvasWidth, canvasHeight, scale),
        ),
    );

    return composeImages(
        entries,
        pageWidth,
        pageHeight,
        options.format ?? 'image/png',
    );
}

async function buildComposeEntry(
    resolved: ResolvedCanvasImage,
    canvasWidth: number,
    canvasHeight: number,
    scale: number,
): Promise<ComposeImageEntry> {
    const placement = getCompositeImagePlacement(
        resolved,
        canvasWidth,
        canvasHeight,
        scale,
    );

    const { requestWidth, ...adjustments } = getCompositeImageAdjustments(
        resolved,
        placement,
    );
    const blob = await fetchExportImageBlob(resolved, { width: requestWidth });

    return {
        blob,
        ...placement,
        ...adjustments,
    };
}

type WorldLayoutEntry = {
    resolved: ResolvedCanvasImage;
    x: number;
    y: number;
    width: number;
};

type WorldLayout = {
    entries: WorldLayoutEntry[];
    worldWidth: number;
    worldHeight: number;
};

/** Canvases laid out together that this plugin can produce an image from. */
export function getVisibleCanvasesForDownload(viewerState: ViewerState): any[] {
    return getVisibleCanvasEntries({
        canvases: viewerState.canvases,
        currentCanvasId: viewerState.canvasId,
        currentCanvasIndex: viewerState.currentCanvasIndex,
        viewingMode: viewerState.viewingMode,
        pagedOffset: viewerState.pagedOffset,
    })
        .map((entry) => entry.canvas)
        .filter((canvas) => !isUnsupportedCanvasFor(viewerState, canvas));
}

function buildWorldLayout(
    viewerState: ViewerState,
    getSelectedChoice?: (canvasId: string) => string | undefined,
): WorldLayout | null {
    const visibleCanvases = getVisibleCanvasesForDownload(viewerState);

    if (!visibleCanvases.length) return null;

    const positioned = visibleCanvases.flatMap((canvas, canvasIndex) => {
        const canvasId = getCanvasId(canvas) ?? `canvas-${canvasIndex}`;
        return resolveAllCanvasImages(canvas, { getSelectedChoice }).map(
            (resolved) => ({
                canvasId,
                x: resolved.x,
                y: resolved.y,
                width: resolved.width,
                sourceWidth: resolved.width,
                sourceHeight: resolved.height,
                tileSource: { resolved },
            }),
        );
    });

    if (!positioned.length) return null;

    const { layouts, sources } = getCanvasDisplayLayouts(positioned, {
        mode: viewerState.viewingMode,
        direction: viewerState.viewingDirection,
        preserveCanvasScale: viewerState.preserveCanvasScale,
    });

    if (!layouts.length) return null;

    const minX = Math.min(...layouts.map((layout) => layout.x));
    const minY = Math.min(...layouts.map((layout) => layout.y));
    const maxX = Math.max(...layouts.map((layout) => layout.x + layout.width));
    const maxY = Math.max(...layouts.map((layout) => layout.y + layout.height));

    const entries: WorldLayoutEntry[] = sources.map((source) => ({
        resolved: (source.tileSource as { resolved: ResolvedCanvasImage })
            .resolved,
        x: source.x - minX,
        y: source.y - minY,
        width: source.width,
    }));

    return { entries, worldWidth: maxX - minX, worldHeight: maxY - minY };
}

export function resolveWorldSizeOptions(
    viewerState: ViewerState,
    getSelectedChoice?: (canvasId: string) => string | undefined,
): ExportSizeOption[] {
    const layout = buildWorldLayout(viewerState, getSelectedChoice);
    if (!layout) return [];

    const reference = layout.entries[0];
    const pxPerUnit =
        reference?.resolved.resourceWidth && reference.width > 0
            ? reference.resolved.resourceWidth / reference.width
            : 1600;

    const nativeWidth = Math.round(layout.worldWidth * pxPerUnit);
    const nativeHeight = Math.round(layout.worldHeight * pxPerUnit);
    if (!nativeWidth || !nativeHeight) return [];

    return buildRelativeSizeOptions(nativeWidth, nativeHeight);
}

export async function exportCurrentWorld(
    viewerState: ViewerState,
    sizeOption: ExportSizeOption,
    options: ExportOptions = {},
): Promise<Blob> {
    const layout = buildWorldLayout(viewerState, options.getSelectedChoice);
    if (!layout) {
        throw new Error('Nothing is currently displayed in the viewer.');
    }

    const { width: pageWidth, height: pageHeight } = clampCompositeSize(
        sizeOption.width,
        sizeOption.height,
    );
    const scale = pageWidth / layout.worldWidth;

    const entries = await Promise.all(
        layout.entries.map(async ({ resolved, x, y, width }) => {
            const pixelWidth = Math.max(1, Math.round(width * scale));
            const aspect =
                resolved.width > 0 && resolved.height > 0
                    ? resolved.height / resolved.width
                    : 1;
            const pixelHeight = Math.max(1, Math.round(pixelWidth * aspect));
            const { requestWidth, ...adjustments } =
                getCompositeImageAdjustments(resolved, {
                    width: pixelWidth,
                    height: pixelHeight,
                });
            const blob = await fetchExportImageBlob(resolved, {
                width: requestWidth,
            });

            return {
                blob,
                x: Math.round(x * scale),
                y: Math.round(y * scale),
                width: pixelWidth,
                height: pixelHeight,
                ...adjustments,
            } satisfies ComposeImageEntry;
        }),
    );

    return composeImages(
        entries,
        pageWidth,
        pageHeight,
        options.format ?? 'image/png',
    );
}
