import {
    buildIiifImageRequestUrl,
    getRegionString,
    type ResolvedCanvasImage,
} from './resolveCanvasImage';
import { parseImageService } from '../renderer/imageService';
import {
    buildSizeLadder,
    isLevel0Profile,
    ladderFromPyramid,
} from '../renderer/sizeLadder';
import {
    buildPyramid,
    tileRegion,
    tileUrl,
    type PyramidLevel,
    type TilePyramid,
} from '../renderer/tilePyramid';

// Browsers cap 2D canvas dimensions/area (commonly ~16k px per side and/or
// ~268MP total). Stay well under that so composite/world exports never
// silently produce a canvas the browser refuses to draw into.
const MAX_CANVAS_DIMENSION = 8000;
const MAX_CANVAS_AREA = 40_000_000;

export type ExportSizeOption = {
    width: number;
    height: number;
    label: string;
    // Only meaningful for a single resolved image (one canonical request
    // URL). Composite/multi-image callers derive their own per-image URLs
    // from `width`/`height` instead, so this is omitted for those options.
    url?: string;
};

export type ComposeImageEntry = {
    blob: Blob;
    x: number;
    y: number;
    width: number;
    height: number;
    /**
     * A region of the fetched image to draw instead of all of it, in the
     * coordinates of the resource as the manifest declares it
     * (`sourceWidth` x `sourceHeight`). The region is scaled onto the pixels
     * actually received, which may be a smaller rendition; where the source
     * size is unknown, the received image is taken to be at full size.
     */
    crop?: {
        x: number;
        y: number;
        width: number;
        height: number;
        sourceWidth: number | null;
        sourceHeight: number | null;
    };
    /** Degrees clockwise, applied after `crop` and `mirror`. */
    rotation?: number;
    /** Mirror horizontally before rotating (Image API `!` rotation). */
    mirror?: boolean;
};

/**
 * The pixel box one painting image occupies on a composite raster that is
 * `scale` times the canvas's size.
 *
 * `image.x/y/width/height` are normalized by the canvas's *width* on both axes
 * (see `ResolvedCanvasImage`), so every component is turned back into canvas
 * units with `canvasWidth`. The box is the annotation's target: the image is
 * stretched to fill it, as the Presentation API paints a resource into its
 * target region, rather than keeping the image's own aspect ratio.
 *
 * `canvasHeight` is kept for signature compatibility; the target box already
 * carries the height.
 */
export function getCompositeImagePlacement(
    image: ResolvedCanvasImage,
    canvasWidth: number,
    _canvasHeight: number,
    scale: number,
) {
    const toPixels = canvasWidth * scale;
    return {
        x: Math.round(image.x * toPixels),
        y: Math.round(image.y * toPixels),
        width: Math.max(1, Math.round(image.width * toPixels)),
        height: Math.max(1, Math.round(image.height * toPixels)),
    };
}

/**
 * Whether an image's `ImageApiSelector` region is applied by the server, as
 * part of the Image API request `getResolvedImageExportUrl` builds. That is
 * the case only for a non-level0 image service; a static resource and a level0
 * service hand back uncropped pixels, which the exporter must crop itself.
 */
export function isServerSideRegion(resolved: ResolvedCanvasImage): boolean {
    return (
        !!resolved.imageApiRegion &&
        !!resolved.serviceId &&
        !isLevel0Profile(resolved.serviceProfile)
    );
}

/**
 * Whether drawing this image onto its target needs work beyond a plain scaled
 * `drawImage`: a region the server will not apply, or a rotation/mirror.
 */
export function needsClientSideAdjustment(
    resolved: ResolvedCanvasImage,
): boolean {
    return (
        (!!resolved.imageApiRegion && !isServerSideRegion(resolved)) ||
        !!resolved.imageApiRotation
    );
}

/**
 * How to fetch one painting image of a composite and what `composeImages` must
 * do to it, for an image that is to fill `placement`.
 *
 * - `requestWidth` is the pixel width to ask the source for. A rotation by 90°
 *   or 270° turns the box's height into the image's width; a region cropped on
 *   the client needs the whole image at a width that leaves the region itself
 *   at the box's resolution.
 * - `crop`, `rotation` and `mirror` go onto the `ComposeImageEntry`.
 */
export function getCompositeImageAdjustments(
    resolved: ResolvedCanvasImage,
    placement: { width: number; height: number },
): {
    requestWidth: number;
    crop?: ComposeImageEntry['crop'];
    rotation?: number;
    mirror?: boolean;
} {
    const rotation = resolved.imageApiRotation ?? null;
    const quarterTurn =
        !!rotation && (rotation.degrees === 90 || rotation.degrees === 270);
    let requestWidth = quarterTurn ? placement.height : placement.width;
    let crop: ComposeImageEntry['crop'];

    if (resolved.imageApiRegion && !isServerSideRegion(resolved)) {
        const region = resolved.imageApiRegion;
        const sourceWidth = resolved.sourceWidth ?? null;
        crop = {
            ...region,
            sourceWidth,
            sourceHeight: resolved.sourceHeight ?? null,
        };
        if (sourceWidth && region.width > 0) {
            requestWidth = Math.round(
                (requestWidth * sourceWidth) / region.width,
            );
        }
    }

    return {
        requestWidth: Math.max(1, requestWidth),
        crop,
        rotation: rotation?.degrees || undefined,
        mirror: rotation?.mirror || undefined,
    };
}

export function downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
}

export async function fetchImageBlob(
    url: string,
    requestInit?: RequestInit,
): Promise<Blob> {
    const response = await fetch(url, requestInit);
    if (!response.ok) {
        throw new Error(`Image request failed with ${response.status}.`);
    }
    return response.blob();
}

/**
 * How a browser reports that an image server declined to let this page read its
 * images. Matched on the message as well as the type, because a bare
 * `instanceof TypeError` would also swallow ordinary programming mistakes and
 * report them to the reader as somebody else's policy.
 */
const CROSS_ORIGIN_FETCH_MESSAGE =
    /failed to fetch|networkerror|load failed|cross-origin|cors/i;

/**
 * Whether a failed export was the image server refusing this page permission to
 * read its images, rather than anything the viewer did wrong.
 *
 * Worth telling apart because the two need opposite responses. A 404 or a
 * malformed manifest is a defect somebody can fix; this is a deliberate policy
 * decision by whoever runs the image server, and the only honest thing a viewer
 * can do is say so and stop. There is no retry, and no workaround that would not
 * be a circumvention.
 *
 * The distinction is invisible to script by design: a browser reports a blocked
 * cross-origin read as an opaque network failure precisely so a page cannot
 * learn anything from it. So this recognises the *shapes* browsers use — a
 * `TypeError` from `fetch` in each engine's wording, and the `SecurityError` a
 * canvas raises when asked to hand back pixels drawn from an image it was not
 * allowed to read.
 *
 * One reader for every export path: a plugin that matched only the `fetch`
 * shapes reported a canvas taint as a generic failure and offered no proxy hint.
 */
export function isCrossOriginImageFailure(error: unknown): boolean {
    if (
        typeof DOMException !== 'undefined' &&
        error instanceof DOMException &&
        error.name === 'SecurityError'
    ) {
        return true;
    }

    return (
        error instanceof Error &&
        error.name === 'TypeError' &&
        CROSS_ORIGIN_FETCH_MESSAGE.test(error.message)
    );
}

/**
 * One segment of a download filename, reduced to what every filesystem accepts.
 */
export function sanitizeFilenamePart(value: string): string {
    return value
        .replace(/[^a-z0-9-_]+/gi, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
}

/**
 * Decode a blob into an `<img>`, revoking the object URL either way.
 */
export async function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
    const objectUrl = URL.createObjectURL(blob);
    try {
        return await new Promise<HTMLImageElement>((resolve, reject) => {
            const element = new Image();
            element.onload = () => resolve(element);
            element.onerror = () =>
                reject(new Error('Unable to decode image for export.'));
            element.src = objectUrl;
        });
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}

/**
 * Draws pre-fetched image blobs onto a single offscreen canvas at their
 * given pixel rects and re-encodes the result as one blob. Shared by
 * pdf-export's per-page rasterization and the image-download plugin's
 * composite-canvas/current-world modes.
 */
export async function composeImages(
    entries: ComposeImageEntry[],
    canvasWidth: number,
    canvasHeight: number,
    format: 'image/png' | 'image/jpeg' = 'image/png',
): Promise<Blob> {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(canvasWidth));
    canvas.height = Math.max(1, Math.round(canvasHeight));

    const context = canvas.getContext('2d');
    if (!context) {
        throw new Error('Unable to create a canvas for image export.');
    }

    for (const entry of entries) {
        const image = await loadImageElement(entry.blob);
        drawComposeEntry(context, image, entry);
    }

    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((value) => {
            if (value) {
                resolve(value);
                return;
            }
            reject(new Error('Unable to export composed image.'));
        }, format);
    });
}

function getCropRect(
    image: HTMLImageElement,
    crop: ComposeImageEntry['crop'],
): { sx: number; sy: number; sw: number; sh: number } {
    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    if (!crop) {
        return { sx: 0, sy: 0, sw: naturalWidth, sh: naturalHeight };
    }

    const scaleX = crop.sourceWidth ? naturalWidth / crop.sourceWidth : 1;
    const scaleY = crop.sourceHeight ? naturalHeight / crop.sourceHeight : 1;
    const sx = Math.min(naturalWidth, Math.max(0, crop.x * scaleX));
    const sy = Math.min(naturalHeight, Math.max(0, crop.y * scaleY));
    return {
        sx,
        sy,
        sw: Math.max(1, Math.min(naturalWidth - sx, crop.width * scaleX)),
        sh: Math.max(1, Math.min(naturalHeight - sy, crop.height * scaleY)),
    };
}

/**
 * Draws one entry into its box: crop (region), then mirror, then rotation —
 * the Image API's order — with the result stretched to fill the box.
 */
function drawComposeEntry(
    context: CanvasRenderingContext2D,
    image: HTMLImageElement,
    entry: ComposeImageEntry,
): void {
    const degrees = entry.rotation ?? 0;

    if (!entry.crop && !degrees && !entry.mirror) {
        context.drawImage(image, entry.x, entry.y, entry.width, entry.height);
        return;
    }

    const { sx, sy, sw, sh } = getCropRect(image, entry.crop);

    if (!degrees && !entry.mirror) {
        context.drawImage(
            image,
            sx,
            sy,
            sw,
            sh,
            entry.x,
            entry.y,
            entry.width,
            entry.height,
        );
        return;
    }

    // Rotate at the source resolution on a scratch canvas sized to the
    // rotated bounding box, then stretch that onto the box — so the box is
    // filled exactly as by an Image API server that rotated the region.
    const radians = (degrees * Math.PI) / 180;
    const cos = Math.abs(Math.cos(radians));
    const sin = Math.abs(Math.sin(radians));
    const rotatedWidth = Math.max(1, Math.round(sw * cos + sh * sin));
    const rotatedHeight = Math.max(1, Math.round(sw * sin + sh * cos));
    const scratch = document.createElement('canvas');
    scratch.width = rotatedWidth;
    scratch.height = rotatedHeight;
    const scratchContext = scratch.getContext('2d');
    if (!scratchContext) {
        throw new Error('Unable to create a canvas for image export.');
    }
    scratchContext.translate(rotatedWidth / 2, rotatedHeight / 2);
    scratchContext.rotate(radians);
    if (entry.mirror) {
        scratchContext.scale(-1, 1);
    }
    scratchContext.drawImage(image, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);

    context.drawImage(scratch, entry.x, entry.y, entry.width, entry.height);
}

/**
 * Scales width/height down (preserving aspect ratio) so neither dimension
 * nor total area exceeds what browsers reliably allow for a 2D canvas.
 */
export function clampCompositeSize(
    width: number,
    height: number,
): { width: number; height: number; clamped: boolean } {
    let scale = 1;

    if (width > MAX_CANVAS_DIMENSION) {
        scale = Math.min(scale, MAX_CANVAS_DIMENSION / width);
    }
    if (height > MAX_CANVAS_DIMENSION) {
        scale = Math.min(scale, MAX_CANVAS_DIMENSION / height);
    }

    const area = width * height;
    if (area * scale * scale > MAX_CANVAS_AREA) {
        scale = Math.min(scale, Math.sqrt(MAX_CANVAS_AREA / area));
    }

    if (scale >= 1) {
        return {
            width: Math.round(width),
            height: Math.round(height),
            clamped: false,
        };
    }

    return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
        clamped: true,
    };
}

/**
 * Builds the export request URL for a single resolved image at an optional
 * target pixel size.
 *
 * A level0 service has no request URL derivable from the manifest at all: what
 * it will answer is only knowable from `info.json`, and the base URI those
 * requests go to can differ from the one that fetched the document (see
 * {@link fetchExportImageBlob}). So this reports the published resource — the
 * one image such a manifest guarantees without asking — and callers that can
 * afford a fetch should go through `fetchExportImageBlob` instead of this.
 */
export function getResolvedImageExportUrl(
    resolved: ResolvedCanvasImage,
    options: { width?: number; height?: number } = {},
): string | null {
    if (isLevel0Profile(resolved.serviceProfile)) {
        return resolved.resourceId ?? null;
    }

    if (resolved.serviceId) {
        const region = resolved.imageApiRegion
            ? getRegionString(resolved.imageApiRegion)
            : undefined;
        const hasSize = Boolean(options.width || options.height);

        return buildIiifImageRequestUrl(resolved.serviceId, {
            region,
            size: hasSize ? undefined : 'max',
            width: options.width,
            height: options.height,
        });
    }

    return resolved.resourceId ?? null;
}

/**
 * Whether a manifest's declared image-service profile is level0 — the one fact
 * that decides whether an exporter may build a request URL from the manifest at
 * all, or has to read `info.json` first (see {@link fetchExportImageBlob}).
 *
 * A thin alias over `renderer/sizeLadder.isLevel0Profile`, exported so both
 * export plugins can ask it without the renderer's whole source model becoming
 * public API. What it saves a caller is the three spellings a profile uses in the
 * wild — the bare version 3 token, the version 2 profile URI, and the version 1
 * `#level0` fragment — the last of which hand-rolled checks reliably miss.
 */
export function isLevel0ImageService(profile: unknown): boolean {
    return isLevel0Profile(profile);
}

/**
 * A level0 service's exportable resolutions, read from its own `info.json`.
 *
 * A level0 service serves only precomputed derivatives, so an export ladder for
 * one is not a set of fractions of the original — it is the list of images that
 * actually exist. Derived through the renderer's own source model
 * (`renderer/tilePyramid` and `renderer/sizeLadder`), which is the second
 * consumer that model has: what export offers and what the renderer requests
 * are the same list, built by the same code.
 *
 * `pyramid` is the distinction between the two level0 shapes, and it decides how
 * a resolution is fetched rather than merely which ones exist — see
 * {@link level0RungUrl}.
 */
type Level0Export = {
    ladder: TilePyramid;
    /** Non-null exactly when the service advertises a tile grid. */
    pyramid: TilePyramid | null;
};

/**
 * `info.json` for a service, or `null` if it did not arrive or is not one.
 *
 * Deliberately its own fetch rather than the renderer's page-shared
 * `imageServiceCache`: an auth gateway that signs `info.json`'s `id` signs it
 * with an expiry, and the cache's whole point is that it never refetches. A
 * download that reused a base URI captured when the canvas first came into view
 * would 401 in exactly the sessions the signing exists for.
 */
async function fetchServiceFacts(serviceId: string) {
    try {
        const response = await fetch(`${serviceId}/info.json`);
        if (!response.ok) return null;
        return parseImageService(await response.json());
    } catch {
        return null;
    }
}

async function resolveLevel0Export(
    resolved: ResolvedCanvasImage,
): Promise<Level0Export | null> {
    if (!resolved.serviceId) return null;

    // `resolveCanvasImage` already strips this, but a caller may hand us a
    // `ResolvedCanvasImage` it built itself.
    const serviceId = resolved.serviceId.endsWith('/info.json')
        ? resolved.serviceId.slice(0, -'/info.json'.length)
        : resolved.serviceId;

    const facts = await fetchServiceFacts(serviceId);
    if (!facts) return null;

    const pyramid = buildPyramid(serviceId, facts);
    const ladder = pyramid
        ? ladderFromPyramid(pyramid)
        : buildSizeLadder(serviceId, facts);
    if (!ladder) return null;

    return { ladder, pyramid };
}

/**
 * The whole-image request URL for one rung, or `null` when the service holds no
 * single file for it.
 *
 * A service advertising only `sizes[]` has nothing but whole images, so every
 * rung is one request. A **static tile tree** is different, and the difference
 * is the bug this function exists to state: the files it holds are its tiles,
 * plus the full-size whole image that level0 compliance requires at the
 * canonical whole-image URL. It need not hold a whole-image derivative at every
 * scale factor, and the trees in the wild do not — asking for one 404s, which is
 * what a size picker offering six resolutions and delivering one looked like.
 * `null` sends the caller to {@link composePyramidLevel}, which asks for the
 * tiles instead: the exact URLs the renderer paints that level with.
 */
function level0RungUrl(
    { ladder, pyramid }: Level0Export,
    rung: PyramidLevel,
): string | null {
    if (!pyramid) return tileUrl(ladder, rung, 0, 0);

    const isFullSize =
        rung.width === ladder.width && rung.height === ladder.height;
    return isFullSize ? tileUrl(ladder, rung, 0, 0) : null;
}

/** Whether `composeImages` can hold an image this large. */
function canCompose(width: number, height: number): boolean {
    return (
        width <= MAX_CANVAS_DIMENSION &&
        height <= MAX_CANVAS_DIMENSION &&
        width * height <= MAX_CANVAS_AREA
    );
}

/** Whether an export can produce this rung at all, by either route. */
function isRungExportable(
    source: Level0Export,
    rung: PyramidLevel,
    level: PyramidLevel | undefined,
): boolean {
    if (level0RungUrl(source, rung)) return true;
    return Boolean(level) && canCompose(rung.width, rung.height);
}

/**
 * One pyramid level as a single image, stitched from its tiles.
 *
 * The tile URLs and the tile geometry both come from `renderer/tilePyramid`, so
 * this asks for precisely the files the viewer is already displaying — including
 * the partial tiles at the right and bottom edges, and including the request
 * spelling a static version 3 tree needs (`tileUrl` owns that, and this must not
 * learn it a second time). Each tile is drawn at the size it was requested at,
 * so the composite is exact and not resampled.
 */
async function composePyramidLevel(
    pyramid: TilePyramid,
    level: PyramidLevel,
    format: 'image/png' | 'image/jpeg',
    imageRequest: RequestInit | undefined,
): Promise<Blob> {
    const entries: ComposeImageEntry[] = [];

    for (let row = 0; row < level.rows; row += 1) {
        for (let column = 0; column < level.columns; column += 1) {
            const region = tileRegion(pyramid, level, column, row);
            entries.push({
                blob: await fetchImageBlob(
                    tileUrl(pyramid, level, column, row),
                    imageRequest,
                ),
                // Region offsets are whole multiples of the tile span, so this
                // is exact: no seam can open up from rounding.
                x: column * pyramid.tileSize,
                y: row * pyramid.tileSize,
                width: Math.max(1, Math.ceil(region.width / level.scaleFactor)),
                height: Math.max(
                    1,
                    Math.ceil(region.height / level.scaleFactor),
                ),
            });
        }
    }

    return composeImages(entries, level.width, level.height, format);
}

/**
 * The rung to serve a request for `width` from: the smallest that is at least as
 * wide, so the caller downsamples rather than upscales, and the largest
 * available when none is big enough. With no width asked for, the largest —
 * "Original".
 */
function pickRung(ladder: TilePyramid, width?: number): PyramidLevel {
    const rungs = ladder.levels;
    const largest = rungs[rungs.length - 1];
    if (!width) return largest;
    return rungs.find((rung) => rung.width >= width) ?? largest;
}

async function fetchLevel0Blob(
    source: Level0Export,
    width: number | undefined,
    format: 'image/png' | 'image/jpeg',
    imageRequest: RequestInit | undefined,
): Promise<Blob> {
    const { ladder, pyramid } = source;
    const rung = pickRung(ladder, width);
    const url = level0RungUrl(source, rung);
    if (url) return fetchImageBlob(url, imageRequest);

    const level = pyramid?.levels[rung.level];
    // A level too large to stitch onto one canvas falls back to the full-size
    // whole image, which is a single request and always exists. That is more
    // pixels than were asked for, never fewer, so a caller drawing it into a
    // placement box still gets the right picture.
    if (!level || !canCompose(rung.width, rung.height)) {
        return fetchImageBlob(
            tileUrl(ladder, ladder.levels[ladder.levels.length - 1], 0, 0),
            imageRequest,
        );
    }

    return composePyramidLevel(pyramid!, level, format, imageRequest);
}

/**
 * The pixels for one resolved image at (about) a target width — however many
 * requests that takes.
 *
 * The seam an exporter should reach for instead of
 * {@link getResolvedImageExportUrl}, because for a level0 source no single URL
 * is the answer: the base URI to request from is only in `info.json` (an auth
 * gateway can sign it), and a static tile tree may hold the wanted resolution
 * only as tiles. Both are handled here so that every export mode — one image, a
 * composited canvas, the whole current view — gets them by construction rather
 * than each reimplementing the parts it happens to need.
 *
 * `target.url` is the fast path: an {@link ExportSizeOption} that carries one is
 * already a single canonical request, so passing the option straight through
 * spends no extra fetch.
 *
 * `target.imageRequest` is merged into every image request this makes — a
 * resolution assembled from tiles carries it on each tile — so a service behind
 * authentication is reached the same way whatever its compliance level. It
 * cannot make a service that withholds `Access-Control-Allow-Origin` readable;
 * nothing in the browser can, and an export against one fails.
 */
export async function fetchExportImageBlob(
    resolved: ResolvedCanvasImage,
    target: {
        url?: string;
        width?: number;
        height?: number;
        format?: 'image/png' | 'image/jpeg';
        imageRequest?: RequestInit;
    } = {},
): Promise<Blob> {
    const { imageRequest } = target;

    if (target.url) return fetchImageBlob(target.url, imageRequest);

    if (isLevel0Profile(resolved.serviceProfile)) {
        const source = await resolveLevel0Export(resolved);
        if (source) {
            return fetchLevel0Blob(
                source,
                target.width,
                target.format ??
                    (source.ladder.format === 'png'
                        ? 'image/png'
                        : 'image/jpeg'),
                imageRequest,
            );
        }
        // `info.json` never arrived. The published resource is all that is left,
        // and it is what this path returned unconditionally before.
    }

    const url = getResolvedImageExportUrl(resolved, {
        width: target.width,
        height: target.height,
    });
    if (!url) {
        throw new Error('No exportable image found for this canvas.');
    }
    return fetchImageBlob(url, imageRequest);
}

async function resolveLevel0SizeOptions(
    resolved: ResolvedCanvasImage,
): Promise<ExportSizeOption[]> {
    const source = await resolveLevel0Export(resolved);
    if (!source) return [];

    const { ladder, pyramid } = source;
    const seen = new Set<string>();
    const options: ExportSizeOption[] = [];

    for (const rung of ladder.levels) {
        const key = `${rung.width}x${rung.height}`;
        if (seen.has(key)) continue;
        seen.add(key);

        // Only offer what can actually be delivered. A picker listing a
        // resolution the service will not answer is worse than a shorter list.
        if (!isRungExportable(source, rung, pyramid?.levels[rung.level])) {
            continue;
        }

        options.push({
            width: rung.width,
            height: rung.height,
            label: `${rung.width} × ${rung.height}px`,
            // Omitted for a rung that has to be stitched from tiles: there is
            // no one URL for it, which is exactly what `url` documents.
            url: level0RungUrl(source, rung) ?? undefined,
        });
    }

    return options.sort((a, b) => b.width - a.width);
}

export const EXPORT_RESOLUTION_PRESETS = [
    { fraction: 1, label: 'Original' },
    { fraction: 0.5, label: '50%' },
    { fraction: 0.25, label: '25%' },
];

/**
 * Builds a small "Original / 50% / 25%" ladder of pixel dimensions from a
 * native width/height. Shared by the single-image preset resolver below and
 * by the image-download plugin's composite/current-world size pickers,
 * which have no single canonical request URL to attach per option.
 */
export function buildRelativeSizeOptions(
    nativeWidth: number,
    nativeHeight: number,
    getUrl?: (size: {
        width: number;
        height: number;
        isOriginal: boolean;
    }) => string | null | undefined,
): ExportSizeOption[] {
    return EXPORT_RESOLUTION_PRESETS.map(({ fraction, label }) => {
        const width = Math.max(1, Math.round(nativeWidth * fraction));
        const height = Math.max(1, Math.round(nativeHeight * fraction));
        const url = getUrl?.({ width, height, isOriginal: fraction === 1 });

        return {
            width,
            height,
            label: `${label} (${width} × ${height}px)`,
            url: url ?? undefined,
        };
    }).filter((option) => !getUrl || Boolean(option.url));
}

function resolvePresetSizeOptions(
    resolved: ResolvedCanvasImage,
): ExportSizeOption[] {
    const nativeWidth = resolved.resourceWidth;
    const nativeHeight = resolved.resourceHeight;

    if (!resolved.serviceId || !nativeWidth || !nativeHeight) {
        const url = getResolvedImageExportUrl(resolved);
        return url
            ? [
                  {
                      width: nativeWidth ?? 0,
                      height: nativeHeight ?? 0,
                      label: 'Original',
                      url,
                  },
              ]
            : [];
    }

    return buildRelativeSizeOptions(
        nativeWidth,
        nativeHeight,
        ({ width, height, isOriginal }) =>
            getResolvedImageExportUrl(
                resolved,
                isOriginal ? {} : { width, height },
            ),
    );
}

/**
 * Lists the resolutions a single resolved image can be requested/downloaded
 * at. Level0 IIIF services only support a fixed list of pre-rendered sizes
 * (from `info.json`), so those are enumerated exactly; other services get a
 * small set of relative presets built from their native dimensions.
 */
export async function resolveExportSizeOptions(
    resolved: ResolvedCanvasImage,
): Promise<ExportSizeOption[]> {
    if (isLevel0Profile(resolved.serviceProfile)) {
        const levelOptions = await resolveLevel0SizeOptions(resolved);
        if (levelOptions.length) return levelOptions;

        return resolved.resourceId
            ? [
                  {
                      width: resolved.resourceWidth ?? 0,
                      height: resolved.resourceHeight ?? 0,
                      label: 'Original',
                      url: resolved.resourceId,
                  },
              ]
            : [];
    }

    return resolvePresetSizeOptions(resolved);
}
