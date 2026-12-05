/**
 * The moved export-logic unit tests run under happy-dom (as they did in core),
 * whose `Blob` implements `arrayBuffer()` — the pdf-lib embed path this suite
 * exercises depends on it. The conformance suite keeps the file-default jsdom
 * environment from `vitest.config.ts`.
 *
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let mockPdfDoc: any;

vi.mock('pdf-lib', () => ({
    StandardFonts: {
        Helvetica: 'Helvetica',
        HelveticaBold: 'HelveticaBold',
    },
    TextRenderingMode: {
        Invisible: 'Invisible',
    },
    PDFDocument: {
        create: vi.fn(async () => mockPdfDoc),
    },
    popGraphicsState: vi.fn(() => ({ op: 'popGraphicsState' })),
    pushGraphicsState: vi.fn(() => ({ op: 'pushGraphicsState' })),
    rgb: vi.fn((r: number, g: number, b: number) => ({ type: 'rgb', r, g, b })),
    setTextRenderingMode: vi.fn((mode: string) => ({
        op: 'setTextRenderingMode',
        mode,
    })),
}));

// Mock the shared public seam `exportPdf` imports from. `composeImages` is
// stubbed (jsdom/happy-dom have no real 2D canvas encoder); everything else is
// the real compiled core util, so the IIIF resolution paths are exercised for
// real. Requires the workspace to be built (`pnpm build:all`) so
// `triiiceratops/image-export` resolves from core's dist.
vi.mock('triiiceratops/image-export', async (importOriginal) => {
    const actual =
        await importOriginal<typeof import('triiiceratops/image-export')>();
    return {
        ...actual,
        composeImages: vi.fn(async () => createImageBlob()),
    };
});

import { TextRenderingMode } from 'pdf-lib';

import {
    buildCoverSheetFields,
    buildImageRequestInit,
    buildPdfFilename,
    DEFAULT_PDF_EXPORT_MESSAGES,
    exportCanvasRangeAsPdf,
    extractOcrTextOverlays,
    normalizeCanvasRange,
} from './exportPdf';
import { composeImages } from 'triiiceratops/image-export';

function createMockPage() {
    return {
        drawImage: vi.fn(),
        drawLine: vi.fn(),
        drawText: vi.fn(),
        getSize: () => ({ width: 1000, height: 500 }),
        pushOperators: vi.fn(),
    };
}

function createMockPdfDoc(page = createMockPage()) {
    const font = {
        heightAtSize: (size: number) => size * 0.8,
        widthOfTextAtSize: (text: string, size: number) =>
            Math.max(1, text.length * size * 0.5),
    };

    return {
        page,
        addPage: vi.fn(() => page),
        embedFont: vi.fn(async () => font),
        embedPng: vi.fn(async () => ({ width: 1000, height: 500 })),
        embedJpg: vi.fn(async () => ({ width: 1000, height: 500 })),
        save: vi.fn(async () => new Uint8Array([1, 2, 3])),
    };
}

function createCanvas(id: string, label = id) {
    return {
        id,
        label,
        width: 1000,
        height: 500,
        items: annotationPages({
            target: id,
            body: {
                id: `https://example.org/${encodeURIComponent(id)}.png`,
                type: 'Image',
                format: 'image/png',
                width: 1000,
                height: 500,
            },
        }),
    };
}

function createCanvasWithImage(
    id: string,
    canvasDimensions: { width: number; height: number },
    imageDimensions?: { width: number; height: number },
) {
    return {
        id,
        label: id,
        width: canvasDimensions.width,
        height: canvasDimensions.height,
        items: annotationPages({
            target: id,
            body: {
                id: `https://example.org/${encodeURIComponent(id)}.png`,
                type: 'Image',
                format: 'image/png',
                ...(imageDimensions || {}),
            },
        }),
    };
}

/**
 * Wrap painting annotations in an `AnnotationPage`, the way a IIIF v3 canvas
 * carries them.
 *
 * Core's painting-annotation enumeration reads `canvas.items[].items[]` (v3)
 * or `canvas.images[]` (v2) directly, so these canvases carry that raw JSON
 * shape rather than any accessor wrapper.
 */
function annotationPages(...annotations: unknown[]) {
    return [
        {
            id: 'https://example.org/annotation-page/1',
            type: 'AnnotationPage',
            items: annotations,
        },
    ];
}

function createIiifCanvas(
    id: string,
    dimensions: { width: number; height: number },
) {
    return {
        id,
        width: dimensions.width,
        height: dimensions.height,
        items: annotationPages({
            body: {
                id: `https://example.org/static/${encodeURIComponent(id)}.jpg`,
                type: 'Image',
                service: {
                    id: `https://example.org/iiif/${encodeURIComponent(id)}`,
                    type: 'ImageService3',
                },
            },
        }),
    };
}

/**
 * A COMPOSITE of two traits no single vendored fixture carries together, so one
 * canvas exercises both at once. Core gets the **unsupported presentation** for
 * it either way.
 *
 * - A lone `Video` painting body, from `av/0003-mvm-video` — whose canvas has no
 *   `thumbnail` at all.
 * - A poster `thumbnail`, from the opera fixtures (`av/0064-opera-one-canvas`),
 *   whose entry is `{id, type: 'Image'}`. The `format` here is added, not
 *   vendored: the thumbnail is what an export that merely failed to resolve an
 *   image would fall through to, so the fixture has to carry one for the test to
 *   mean anything.
 */
function createVideoCanvas(id: string) {
    return {
        id,
        label: id,
        width: 640,
        height: 360,
        duration: 12,
        thumbnail: [
            {
                id: `https://example.org/poster/${id}.jpg`,
                type: 'Image',
                format: 'image/jpeg',
            },
        ],
        items: annotationPages({
            target: id,
            body: {
                id: `https://example.org/media/${id}.mp4`,
                type: 'Video',
                format: 'video/mp4',
                width: 640,
                height: 360,
                duration: 12,
            },
        }),
    };
}

function createOcrAnnotation(text: string) {
    return {
        id: `ocr-${text}`,
        motivation: 'supplementing',
        body: {
            type: 'TextualBody',
            value: text,
            format: 'text/plain',
        },
        target: 'https://example.org/canvas/1#xywh=10,20,300,40',
    };
}

function createImageBlob() {
    return new Blob([new Uint8Array([137, 80, 78, 71])], {
        type: 'image/png',
    });
}

function getDrawnTexts(page: { drawText: ReturnType<typeof vi.fn> }) {
    return page.drawText.mock.calls.map(([text]) => text);
}

function getLastDrawTextOptions(page: { drawText: ReturnType<typeof vi.fn> }) {
    const lastCall = page.drawText.mock.calls.at(-1);
    return lastCall?.[1];
}

describe('exportCanvasRangeAsPdf', () => {
    let createObjectUrlSpy: ReturnType<typeof vi.spyOn>;
    let revokeObjectUrlSpy: ReturnType<typeof vi.spyOn>;
    let anchorClickSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        const page = createMockPage();
        mockPdfDoc = createMockPdfDoc(page);
        vi.mocked(composeImages).mockClear();
        createObjectUrlSpy = vi
            .spyOn(URL, 'createObjectURL')
            .mockReturnValue('blob:mock-pdf');
        revokeObjectUrlSpy = vi
            .spyOn(URL, 'revokeObjectURL')
            .mockImplementation(() => {});
        anchorClickSpy = vi
            .spyOn(HTMLAnchorElement.prototype, 'click')
            .mockImplementation(() => {});
    });

    afterEach(() => {
        createObjectUrlSpy.mockRestore();
        revokeObjectUrlSpy.mockRestore();
        anchorClickSpy.mockRestore();
        vi.restoreAllMocks();
    });

    it('uses getCanvasOcrOverlays and skips manifest annotations', async () => {
        const getCanvasAnnotations = vi.fn(() => [
            createOcrAnnotation('fallback'),
        ]);
        const getCanvasOcrOverlays = vi.fn(() => [
            {
                text: 'provider text',
                x: 10,
                y: 20,
                width: 300,
                height: 40,
            },
        ]);

        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getCanvasOcrOverlays,
            getCanvasAnnotations,
            loadImageBlob: () => createImageBlob(),
        });

        expect(getCanvasOcrOverlays).toHaveBeenCalledWith({
            manifestId: 'https://example.org/manifest',
            canvasId: 'canvas-1',
            canvas: expect.objectContaining({ id: 'canvas-1' }),
            canvasIndex: 0,
        });
        expect(getCanvasAnnotations).not.toHaveBeenCalled();
        expect(getDrawnTexts(mockPdfDoc.page)).toContain('provider text');
    });

    it('sizes the page from the declared canvas dimensions', async () => {
        // The embedded image is 1000×500; the canvas is 3000×3000.
        await exportCanvasRangeAsPdf({
            canvases: [
                createCanvasWithImage(
                    'canvas-1',
                    { width: 3000, height: 3000 },
                    { width: 1000, height: 500 },
                ),
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            loadImageBlob: () => createImageBlob(),
        });

        expect(mockPdfDoc.addPage).toHaveBeenCalledWith([720, 720]);
        expect(mockPdfDoc.page.drawImage).toHaveBeenCalledWith(
            expect.anything(),
            { x: 0, y: 0, width: 720, height: 720 },
        );
    });

    it('never asks a single image service to upscale past the image', async () => {
        const loadImageBlob = vi.fn(async () => createImageBlob());
        await exportCanvasRangeAsPdf({
            canvases: [
                {
                    id: 'small',
                    width: 2000,
                    height: 2000,
                    items: annotationPages({
                        body: {
                            id: 'https://example.org/static/small.jpg',
                            type: 'Image',
                            width: 500,
                            height: 500,
                            service: {
                                id: 'https://example.org/iiif/small',
                                type: 'ImageService3',
                            },
                        },
                    }),
                },
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            loadImageBlob,
        });

        expect(loadImageBlob).toHaveBeenCalledWith(
            expect.objectContaining({
                imageUrl:
                    'https://example.org/iiif/small/full/500,/0/default.jpg',
            }),
        );
    });

    it('places image-space overlays inside a lone image target box', async () => {
        await exportCanvasRangeAsPdf({
            canvases: [
                {
                    id: 'boxed',
                    width: 1000,
                    height: 500,
                    items: annotationPages({
                        target: 'boxed#xywh=500,0,500,250',
                        body: {
                            id: 'https://example.org/static/boxed.png',
                            type: 'Image',
                            format: 'image/png',
                            width: 1000,
                            height: 500,
                        },
                    }),
                },
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            ocrPlacementMode: 'word-anchor',
            ocrSizingMode: 'height-only',
            getCanvasOcrOverlays: () => [
                {
                    text: 'boxed text',
                    x: 100,
                    y: 40,
                    width: 200,
                    height: 40,
                    coordinateSpace: 'image',
                },
            ],
            loadImageBlob: () => createImageBlob(),
        });

        // Half-scale into the box at canvas x=500: (550, 20, 100, 20).
        expect(composeImages).toHaveBeenCalled();
        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({ x: 550, y: 460, size: 25 }),
        );
    });

    it('keeps a very tall page within the PDF page size limit', async () => {
        await exportCanvasRangeAsPdf({
            canvases: [
                createCanvasWithImage(
                    'canvas-1',
                    { width: 1000, height: 80000 },
                    { width: 1000, height: 80000 },
                ),
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            loadImageBlob: () => createImageBlob(),
        });

        expect(mockPdfDoc.addPage).toHaveBeenCalledWith([180, 14400]);
    });

    it('treats an empty overlay array as handled and skips fallback', async () => {
        const getCanvasAnnotations = vi.fn(() => [
            createOcrAnnotation('fallback'),
        ]);

        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getCanvasOcrOverlays: () => [],
            getCanvasAnnotations,
            loadImageBlob: () => createImageBlob(),
        });

        expect(getCanvasAnnotations).not.toHaveBeenCalled();
        expect(getDrawnTexts(mockPdfDoc.page)).toEqual([]);
    });

    it('falls back to manifest annotations when the provider returns null', async () => {
        const getCanvasAnnotations = vi.fn(() => [
            createOcrAnnotation('fallback text'),
        ]);

        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getCanvasOcrOverlays: () => null,
            getCanvasAnnotations,
            loadImageBlob: () => createImageBlob(),
        });

        expect(getCanvasAnnotations).toHaveBeenCalledWith('canvas-1');
        expect(getDrawnTexts(mockPdfDoc.page)).toContain('fallback text');
    });

    it('falls back to manifest annotations when the provider returns undefined', async () => {
        const getCanvasAnnotations = vi.fn(() => [
            createOcrAnnotation('fallback text'),
        ]);

        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getCanvasOcrOverlays: () => undefined,
            getCanvasAnnotations,
            loadImageBlob: () => createImageBlob(),
        });

        expect(getCanvasAnnotations).toHaveBeenCalledWith('canvas-1');
        expect(getDrawnTexts(mockPdfDoc.page)).toContain('fallback text');
    });

    it('falls back to manifest annotations when the provider throws (silently)', async () => {
        // The fallback is best-effort and quiet: no console output, only the
        // observable behavior — manifest annotations are used instead.
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const getCanvasAnnotations = vi.fn(() => [
            createOcrAnnotation('fallback text'),
        ]);

        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getCanvasOcrOverlays: () => {
                throw new Error('provider failed');
            },
            getCanvasAnnotations,
            loadImageBlob: () => createImageBlob(),
        });

        expect(getCanvasAnnotations).toHaveBeenCalledWith('canvas-1');
        expect(getDrawnTexts(mockPdfDoc.page)).toContain('fallback text');
        expect(warnSpy).not.toHaveBeenCalled();
    });

    it('calls the provider only for canvases in the selected export range', async () => {
        const getCanvasOcrOverlays = vi.fn(() => []);

        await exportCanvasRangeAsPdf({
            canvases: [
                createCanvas('canvas-1'),
                createCanvas('canvas-2'),
                createCanvas('canvas-3'),
            ],
            startIndex: 1,
            endIndex: 2,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getCanvasOcrOverlays,
            loadImageBlob: () => createImageBlob(),
        });

        expect(getCanvasOcrOverlays).toHaveBeenCalledTimes(2);
        expect(getCanvasOcrOverlays).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({ canvasId: 'canvas-2', canvasIndex: 1 }),
        );
        expect(getCanvasOcrOverlays).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({ canvasId: 'canvas-3', canvasIndex: 2 }),
        );
    });

    it('normalizes manifest OCR overlays from image coordinates', async () => {
        const getCanvasAnnotations = vi.fn(() => [
            createOcrAnnotation('manifest image-space text'),
        ]);

        await exportCanvasRangeAsPdf({
            canvases: [
                createCanvasWithImage(
                    'canvas-1',
                    { width: 2000, height: 1000 },
                    { width: 1000, height: 500 },
                ),
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getCanvasAnnotations,
            ocrPlacementMode: 'word-anchor',
            ocrSizingMode: 'height-only',
            loadImageBlob: () => createImageBlob(),
        });

        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({
                x: 10,
                y: 440,
                size: 50,
                opacity: 0.001,
            }),
        );
    });

    it('keeps provider overlays without coordinateSpace in legacy canvas space', async () => {
        await exportCanvasRangeAsPdf({
            canvases: [
                createCanvasWithImage(
                    'canvas-1',
                    { width: 2000, height: 1000 },
                    { width: 1000, height: 500 },
                ),
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            ocrPlacementMode: 'word-anchor',
            ocrSizingMode: 'height-only',
            getCanvasOcrOverlays: () => [
                {
                    text: 'legacy provider text',
                    x: 10,
                    y: 20,
                    width: 300,
                    height: 40,
                },
            ],
            loadImageBlob: () => createImageBlob(),
        });

        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({
                x: 5,
                y: 470,
                size: 25,
                opacity: 0.001,
            }),
        );
    });

    it('normalizes provider overlays marked as image-space', async () => {
        await exportCanvasRangeAsPdf({
            canvases: [
                createCanvasWithImage(
                    'canvas-1',
                    { width: 2000, height: 1000 },
                    { width: 1000, height: 500 },
                ),
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            ocrPlacementMode: 'word-anchor',
            ocrSizingMode: 'height-only',
            getCanvasOcrOverlays: () => [
                {
                    text: 'image provider text',
                    x: 10,
                    y: 20,
                    width: 300,
                    height: 40,
                    coordinateSpace: 'image',
                },
            ],
            loadImageBlob: () => createImageBlob(),
        });

        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({
                x: 10,
                y: 440,
                size: 50,
                opacity: 0.001,
            }),
        );
    });

    it('uses per-axis scaling for image-space overlays', async () => {
        await exportCanvasRangeAsPdf({
            canvases: [
                createCanvasWithImage(
                    'canvas-1',
                    { width: 2000, height: 1000 },
                    { width: 1000, height: 400 },
                ),
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            ocrPlacementMode: 'word-anchor',
            ocrSizingMode: 'height-only',
            getCanvasOcrOverlays: () => [
                {
                    text: 'aspect test',
                    x: 10,
                    y: 20,
                    width: 300,
                    height: 40,
                    coordinateSpace: 'image',
                },
            ],
            loadImageBlob: () => createImageBlob(),
        });

        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({
                x: 10,
                y: 425,
                size: 62.5,
                opacity: 0.001,
            }),
        );
    });

    it('falls back to canvas-space placement when image-space overlays lack source dimensions', async () => {
        // The fallback is best-effort and quiet: no console output, only the
        // observable legacy canvas-space placement.
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

        await exportCanvasRangeAsPdf({
            canvases: [
                createCanvasWithImage('canvas-1', {
                    width: 2000,
                    height: 1000,
                }),
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            ocrPlacementMode: 'word-anchor',
            ocrSizingMode: 'height-only',
            getCanvasOcrOverlays: () => [
                {
                    text: 'fallback text',
                    x: 10,
                    y: 20,
                    width: 300,
                    height: 40,
                    coordinateSpace: 'image',
                },
            ],
            loadImageBlob: () => createImageBlob(),
        });

        expect(warnSpy).not.toHaveBeenCalled();
        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({
                x: 5,
                y: 470,
                size: 25,
                opacity: 0.001,
            }),
        );
    });

    it('preserves the default fit-box OCR placement behavior', async () => {
        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getCanvasOcrOverlays: () => [
                {
                    text: 'significantly longer text',
                    x: 10,
                    y: 20,
                    width: 300,
                    height: 40,
                },
            ],
            loadImageBlob: () => createImageBlob(),
        });

        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({
                x: 10,
                y: 448.96,
                size: 27.599999999999998,
                opacity: 0.001,
            }),
        );
    });

    it('supports word-anchor placement with height-only sizing', async () => {
        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            ocrPlacementMode: 'word-anchor',
            ocrSizingMode: 'height-only',
            getCanvasOcrOverlays: () => [
                {
                    text: 'significantly longer text',
                    x: 10,
                    y: 20,
                    width: 300,
                    height: 40,
                },
            ],
            loadImageBlob: () => createImageBlob(),
        });

        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({
                x: 10,
                y: 440,
                size: 50,
                opacity: 0.001,
            }),
        );
    });

    it('draws OCR text visibly in debug mode', async () => {
        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            ocrVisibilityMode: 'debug',
            getCanvasOcrOverlays: () => [
                {
                    text: 'debug text',
                    x: 10,
                    y: 20,
                    width: 300,
                    height: 40,
                },
            ],
            loadImageBlob: () => createImageBlob(),
        });

        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({
                opacity: 1,
                color: { type: 'rgb', r: 1, g: 0, b: 0 },
            }),
        );
    });

    it('uses invisible text rendering mode when requested', async () => {
        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            ocrVisibilityMode: 'invisible',
            getCanvasOcrOverlays: () => [
                {
                    text: 'hidden text',
                    x: 10,
                    y: 20,
                    width: 300,
                    height: 40,
                },
            ],
            loadImageBlob: () => createImageBlob(),
        });

        expect(mockPdfDoc.page.pushOperators).toHaveBeenCalledWith(
            expect.objectContaining({ op: 'pushGraphicsState' }),
            expect.objectContaining({
                op: 'setTextRenderingMode',
                mode: TextRenderingMode.Invisible,
            }),
        );
        expect(mockPdfDoc.page.pushOperators).toHaveBeenLastCalledWith(
            expect.objectContaining({ op: 'popGraphicsState' }),
        );
        expect(getLastDrawTextOptions(mockPdfDoc.page)).toEqual(
            expect.objectContaining({
                x: 10,
                y: 440,
                size: 50,
            }),
        );
        expect(
            getLastDrawTextOptions(mockPdfDoc.page)?.opacity,
        ).toBeUndefined();
    });

    it('requests spread canvases by height to preserve more raster detail', async () => {
        const loadImageBlob = vi.fn(() => createImageBlob());

        await exportCanvasRangeAsPdf({
            canvases: [
                createIiifCanvas('spread-canvas', {
                    width: 3000,
                    height: 1500,
                }),
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1800,
            manifestId: 'https://example.org/manifest',
            loadImageBlob,
        });

        expect(loadImageBlob).toHaveBeenCalledWith(
            expect.objectContaining({
                imageUrl:
                    'https://example.org/iiif/spread-canvas/full/,1500/0/default.jpg',
            }),
        );
    });

    it('keeps portrait IIIF canvas requests width-constrained', async () => {
        const loadImageBlob = vi.fn(() => createImageBlob());

        await exportCanvasRangeAsPdf({
            canvases: [
                createIiifCanvas('portrait-canvas', {
                    width: 1200,
                    height: 3000,
                }),
            ],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1800,
            manifestId: 'https://example.org/manifest',
            loadImageBlob,
        });

        expect(loadImageBlob).toHaveBeenCalledWith(
            expect.objectContaining({
                imageUrl:
                    'https://example.org/iiif/portrait-canvas/full/1200,/0/default.jpg',
            }),
        );
    });

    it('composites every image on a composite canvas onto one page instead of dropping all but the first', async () => {
        const loadImageBlob = vi.fn(() => createImageBlob());
        const compositeCanvas = {
            id: 'composite-canvas',
            width: 800,
            height: 1000,
            items: annotationPages(
                {
                    target: 'http://example.org/canvas/1#xywh=0,0,400,1000',
                    body: {
                        id: 'http://example.org/image/1a',
                        width: 400,
                        height: 1000,
                        service: {
                            id: 'http://example.org/iiif/image1a',
                            type: 'ImageService2',
                            profile: 'http://iiif.io/api/image/2/level1.json',
                        },
                    },
                },
                {
                    target: 'http://example.org/canvas/1#xywh=400,0,400,1000',
                    body: {
                        id: 'http://example.org/image/1b',
                        width: 400,
                        height: 1000,
                        service: {
                            id: 'http://example.org/iiif/image1b',
                            type: 'ImageService2',
                            profile: 'http://iiif.io/api/image/2/level1.json',
                        },
                    },
                },
            ),
        };

        const result = await exportCanvasRangeAsPdf({
            canvases: [compositeCanvas],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 800,
            manifestId: 'https://example.org/manifest',
            loadImageBlob,
        });

        expect(result.exportedCount).toBe(1);
        expect(result.failedCanvases).toEqual([]);

        // Both images were fetched, not just the first.
        expect(loadImageBlob).toHaveBeenCalledTimes(2);
        expect(loadImageBlob).toHaveBeenCalledWith(
            expect.objectContaining({
                imageUrl: expect.stringContaining('image1a'),
            }),
        );
        expect(loadImageBlob).toHaveBeenCalledWith(
            expect.objectContaining({
                imageUrl: expect.stringContaining('image1b'),
            }),
        );

        // Composited side by side onto a single page-sized raster.
        expect(composeImages).toHaveBeenCalledTimes(1);
        const [entries, pageWidth, pageHeight, format] =
            vi.mocked(composeImages).mock.calls[0];
        expect(pageWidth).toBe(800);
        expect(pageHeight).toBe(1000);
        expect(mockPdfDoc.addPage).toHaveBeenCalledWith([192, 240]);
        expect(format).toBe('image/jpeg');
        expect(entries).toEqual([
            expect.objectContaining({ x: 0, y: 0, width: 400, height: 1000 }),
            expect.objectContaining({
                x: 400,
                y: 0,
                width: 400,
                height: 1000,
            }),
        ]);

        // Only one page was added for the composite canvas, not two.
        expect(mockPdfDoc.addPage).toHaveBeenCalledTimes(1);
    });

    it('preserves manifest-based OCR when no provider is configured', async () => {
        const getCanvasAnnotations = vi.fn(() => [
            createOcrAnnotation('manifest text'),
        ]);

        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getCanvasAnnotations,
            loadImageBlob: () => createImageBlob(),
        });

        expect(getCanvasAnnotations).toHaveBeenCalledWith('canvas-1');
        expect(getDrawnTexts(mockPdfDoc.page)).toContain('manifest text');
    });

    it('uses an explicit filename for the PDF download', async () => {
        const appendChildSpy = vi.spyOn(document.body, 'appendChild');

        const result = await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            filename: 'custom-export.pdf',
            loadImageBlob: () => createImageBlob(),
        });

        const anchor = appendChildSpy.mock.calls.at(-1)?.[0];

        expect(result.filename).toBe('custom-export.pdf');
        expect(anchor).toBeInstanceOf(HTMLAnchorElement);
        expect((anchor as HTMLAnchorElement).href).toBe('blob:mock-pdf');
        expect((anchor as HTMLAnchorElement).download).toBe(
            'custom-export.pdf',
        );
    });

    it('uses getFilename for the PDF download when no explicit filename is configured', async () => {
        const appendChildSpy = vi.spyOn(document.body, 'appendChild');
        const canvases = [
            createCanvas('canvas-1'),
            createCanvas('canvas-2'),
            createCanvas('canvas-3'),
        ];
        const getFilename = vi.fn(() => 'dynamic-export.pdf');

        const result = await exportCanvasRangeAsPdf({
            canvases,
            startIndex: 2,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            manifestLabel: 'Example Manifest',
            getFilename,
            loadImageBlob: () => createImageBlob(),
        });

        const anchor = appendChildSpy.mock.calls.at(-1)?.[0];

        expect(getFilename).toHaveBeenCalledWith({
            manifestId: 'https://example.org/manifest',
            manifestLabel: 'Example Manifest',
            startIndex: 0,
            endIndex: 2,
            indices: [0, 1, 2],
            canvases,
            exportedCount: 3,
            failedCanvases: [],
            defaultFilename: 'Example-Manifest-1-3.pdf',
        });
        expect(result.filename).toBe('dynamic-export.pdf');
        expect(anchor).toBeInstanceOf(HTMLAnchorElement);
        expect((anchor as HTMLAnchorElement).download).toBe(
            'dynamic-export.pdf',
        );
    });

    it('prefers an explicit filename over getFilename', async () => {
        const getFilename = vi.fn(() => 'dynamic-export.pdf');

        const result = await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            filename: 'custom-export.pdf',
            getFilename,
            loadImageBlob: () => createImageBlob(),
        });

        expect(getFilename).not.toHaveBeenCalled();
        expect(result.filename).toBe('custom-export.pdf');
    });

    it.each([null, undefined, ''])(
        'falls back to a generated filename when getFilename returns %s',
        async (dynamicFilename) => {
            const appendChildSpy = vi.spyOn(document.body, 'appendChild');

            const result = await exportCanvasRangeAsPdf({
                canvases: [createCanvas('canvas-1')],
                startIndex: 0,
                endIndex: 0,
                targetWidth: 1000,
                manifestId: 'https://example.org/manifest',
                getFilename: () => dynamicFilename,
                loadImageBlob: () => createImageBlob(),
            });

            const anchor = appendChildSpy.mock.calls.at(-1)?.[0];

            expect(result.filename).toBe('manifest-1-1.pdf');
            expect(anchor).toBeInstanceOf(HTMLAnchorElement);
            expect((anchor as HTMLAnchorElement).download).toBe(
                'manifest-1-1.pdf',
            );
        },
    );

    /**
     * The **unsupported presentation** edge, as an export sees it: a canvas
     * whose **painting annotations** place nothing core can render has no page
     * in a PDF of the pictures, and is left out silently rather than recorded
     * as a canvas that failed. It is not a failure — there was never an image
     * to fetch — and the poster thumbnail such a canvas often carries is an
     * accompanying image, not a stand-in for content this export cannot
     * represent.
     *
     * A **canvas claim** does not enter into it: whether a raster can be
     * produced is decided by the canvas's bodies, so the answer is the same
     * whether or not a plugin is rendering the media on screen.
     */
    it('exports only the image canvases of a mixed manifest, with no failure entries', async () => {
        const loadImageBlob = vi.fn(() => createImageBlob());

        const result = await exportCanvasRangeAsPdf({
            canvases: [
                createCanvas('canvas-1'),
                createVideoCanvas('film'),
                createCanvas('canvas-3'),
            ],
            startIndex: 0,
            endIndex: 2,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            loadImageBlob,
        });

        expect(result.exportedCount).toBe(2);
        expect(result.failedCanvases).toEqual([]);
        expect(mockPdfDoc.addPage).toHaveBeenCalledTimes(2);

        // Neither the media file nor the poster frame was fetched.
        expect(
            loadImageBlob.mock.calls.map(([params]: any[]) => params.imageUrl),
        ).toEqual([
            'https://example.org/canvas-1.png',
            'https://example.org/canvas-3.png',
        ]);
    });

    /**
     * The same edge reached through a Choice, where the classifier and the
     * resolver must agree on which alternative they are looking at. Asked about
     * the alternatives as authored, the classifier answers "not unsupported"
     * because one of them is an image, while resolution takes only the selected
     * one and finds none — leaving the canvas in the range for
     * `getCanvasExportResource` to fall through to its poster.
     */
    it('leaves out a mixed Choice resting on its video alternative', async () => {
        const loadImageBlob = vi.fn(() => createImageBlob());
        const film = createVideoCanvas('film');
        const mixed = {
            ...film,
            items: annotationPages({
                target: 'film',
                body: {
                    type: 'Choice',
                    items: [
                        {
                            id: 'https://example.org/media/film.mp4',
                            type: 'Video',
                            format: 'video/mp4',
                        },
                        {
                            id: 'https://example.org/still/film.jpg',
                            type: 'Image',
                            format: 'image/jpeg',
                        },
                    ],
                },
            }),
        };

        const result = await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1'), mixed],
            startIndex: 0,
            endIndex: 1,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            loadImageBlob,
            getSelectedChoice: () => 'https://example.org/media/film.mp4',
        });

        expect(result.exportedCount).toBe(1);
        expect(result.failedCanvases).toEqual([]);
        expect(
            loadImageBlob.mock.calls.map(([params]: any[]) => params.imageUrl),
        ).toEqual(['https://example.org/canvas-1.png']);
    });

    it('counts the pages it will make, not the canvases it was handed', async () => {
        const progress: string[] = [];
        const getFilename = vi.fn(() => 'mixed.pdf');
        const canvases = [
            createCanvas('canvas-1'),
            createVideoCanvas('film'),
            createCanvas('canvas-3'),
        ];

        await exportCanvasRangeAsPdf({
            canvases,
            startIndex: 0,
            endIndex: 2,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            getFilename,
            onProgress: (message) => progress.push(message),
            loadImageBlob: () => createImageBlob(),
        });

        // The reader is told about two pages, in order, with no gap where the
        // AV canvas would have been.
        expect(
            progress.filter((message) => message.startsWith('Exporting')),
        ).toEqual(['Exporting 1 of 2: canvas-1', 'Exporting 2 of 2: canvas-3']);

        // And the filename provider is handed exactly what went in, so a host
        // naming the file after its contents cannot name a canvas that is not
        // in it. The RANGE the reader asked for is still reported as asked.
        expect(getFilename).toHaveBeenCalledWith(
            expect.objectContaining({
                startIndex: 0,
                endIndex: 2,
                indices: [0, 2],
                canvases: [canvases[0], canvases[2]],
                exportedCount: 2,
                failedCanvases: [],
            }),
        );
    });

    it('refuses an AV-only range rather than saving an empty PDF', async () => {
        await expect(
            exportCanvasRangeAsPdf({
                canvases: [createVideoCanvas('film')],
                startIndex: 0,
                endIndex: 0,
                targetWidth: 1000,
                manifestId: 'https://example.org/manifest',
                loadImageBlob: () => createImageBlob(),
            }),
        ).rejects.toThrow(
            DEFAULT_PDF_EXPORT_MESSAGES.errorNoCanvasesExported(),
        );
        expect(mockPdfDoc.save).not.toHaveBeenCalled();
    });

    it('breaks a cover sheet value too long for one line', async () => {
        const currentUrl = `https://example.org/${'a'.repeat(280)}`;

        await exportCanvasRangeAsPdf({
            canvases: [createCanvas('canvas-1')],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
            coverSheet: { fields: [{ label: 'ID', value: 'x' }] },
            currentUrl,
            loadImageBlob: () => createImageBlob(),
        });

        const urlLines = getDrawnTexts(mockPdfDoc.page).filter(
            (text: string) => text.startsWith('https://') || /^a+$/.test(text),
        );
        expect(urlLines.length).toBeGreaterThan(1);
        expect(urlLines.join('')).toBe(currentUrl);
    });
});

describe('level0 image sources', () => {
    let createObjectUrlSpy: ReturnType<typeof vi.spyOn>;
    let revokeObjectUrlSpy: ReturnType<typeof vi.spyOn>;
    let anchorClickSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        mockPdfDoc = createMockPdfDoc();
        createObjectUrlSpy = vi
            .spyOn(URL, 'createObjectURL')
            .mockReturnValue('blob:mock');
        revokeObjectUrlSpy = vi
            .spyOn(URL, 'revokeObjectURL')
            .mockImplementation(() => {});
        anchorClickSpy = vi
            .spyOn(HTMLAnchorElement.prototype, 'click')
            .mockImplementation(() => {});
    });

    afterEach(() => {
        createObjectUrlSpy.mockRestore();
        revokeObjectUrlSpy.mockRestore();
        anchorClickSpy.mockRestore();
        vi.restoreAllMocks();
    });

    /**
     * A canvas painted by a signed level0 static tile tree: `info.json` is served
     * at the advertised service id but declares a DIFFERENT base for image
     * requests, and the manifest's published image is a small thumbnail on
     * another host. Exactly the shape CSNTM publishes.
     */
    function createSignedLevel0Canvas() {
        return {
            id: 'level0-canvas',
            label: 'level0-canvas',
            width: 4000,
            height: 3000,
            items: annotationPages({
                target: 'level0-canvas',
                body: {
                    id: 'https://thumbs.example.net/tiny-thumbnail.jpg',
                    type: 'Image',
                    format: 'image/jpeg',
                    width: 4000,
                    height: 3000,
                    service: [
                        {
                            id: 'https://images.example.org/iiif/level0-image',
                            type: 'ImageService3',
                            profile: 'level0',
                        },
                    ],
                },
            }),
        };
    }

    function stubLevel0Service(): string[] {
        const requested: string[] = [];
        vi.spyOn(globalThis, 'fetch').mockImplementation((async (
            url: string,
        ) => {
            if (String(url).endsWith('/info.json')) {
                return {
                    ok: true,
                    json: async () => ({
                        '@context': 'http://iiif.io/api/image/3/context.json',
                        id: 'https://images.example.org/t/signed/iiif/level0-image',
                        type: 'ImageService3',
                        profile: 'level0',
                        width: 4000,
                        height: 3000,
                        tiles: [{ width: 512, scaleFactors: [1, 8] }],
                    }),
                } as Response;
            }
            requested.push(String(url));
            return {
                ok: true,
                blob: async () => createImageBlob(),
            } as Response;
        }) as unknown as typeof fetch);
        return requested;
    }

    it('embeds the image service, not the thumbnail the manifest publishes', async () => {
        const requested = stubLevel0Service();

        await exportCanvasRangeAsPdf({
            canvases: [createSignedLevel0Canvas()],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 4000,
            manifestId: 'https://example.org/manifest',
        });

        // The base uri from `info.json`, not the advertised service id — and
        // nowhere near the published thumbnail, which is what this path embedded
        // before and would have put a 4000px-wide postage stamp on the page.
        expect(requested).toEqual([
            'https://images.example.org/t/signed/iiif/level0-image/full/max/0/default.jpg',
        ]);
        expect(requested[0]).not.toContain('thumbs.example.net');
    });

    it('fetches a level0 image wide enough for its client-side crop', async () => {
        const requested: string[] = [];
        vi.spyOn(globalThis, 'fetch').mockImplementation((async (
            url: string,
        ) => {
            if (String(url).endsWith('/info.json')) {
                return {
                    ok: true,
                    json: async () => ({
                        '@context': 'http://iiif.io/api/image/3/context.json',
                        id: 'https://images.example.org/iiif/level0-image',
                        type: 'ImageService3',
                        profile: 'level0',
                        width: 4000,
                        height: 3000,
                        sizes: [
                            { width: 1000, height: 750 },
                            { width: 2000, height: 1500 },
                            { width: 4000, height: 3000 },
                        ],
                    }),
                } as Response;
            }
            requested.push(String(url));
            return {
                ok: true,
                blob: async () => createImageBlob(),
            } as Response;
        }) as unknown as typeof fetch);
        const canvas = createSignedLevel0Canvas();
        const annotation = canvas.items[0].items[0] as any;
        annotation.body = {
            type: 'SpecificResource',
            source: annotation.body,
            selector: { type: 'ImageApiSelector', region: '2000,0,2000,3000' },
        };
        canvas.width = 2000;

        await exportCanvasRangeAsPdf({
            canvases: [canvas],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 1000,
            manifestId: 'https://example.org/manifest',
        });

        // The right half fills a 1000px box, so the whole image is needed at 2000.
        expect(requested).toEqual([
            'https://images.example.org/iiif/level0-image/full/2000,/0/default.jpg',
        ]);
        const [[entry]] = vi.mocked(composeImages).mock.calls.at(-1)!;
        expect(entry.crop).toEqual({
            x: 2000,
            y: 0,
            width: 2000,
            height: 3000,
            sourceWidth: 4000,
            sourceHeight: 3000,
        });
    });

    it('still hands a host-supplied loader the published resource URL', async () => {
        stubLevel0Service();
        const loadImageBlob = vi.fn(async () => createImageBlob());

        await exportCanvasRangeAsPdf({
            canvases: [createSignedLevel0Canvas()],
            startIndex: 0,
            endIndex: 0,
            targetWidth: 4000,
            manifestId: 'https://example.org/manifest',
            loadImageBlob,
        });

        // A host that supplies a loader has taken over retrieval entirely, and
        // the documented `imageUrl` for a level0 source does not change.
        expect(loadImageBlob).toHaveBeenCalledWith(
            expect.objectContaining({
                imageUrl: 'https://thumbs.example.net/tiny-thumbnail.jpg',
            }),
        );
    });
});

describe('normalizeCanvasRange', () => {
    it('sorts reversed inputs and returns all indices in range', () => {
        expect(normalizeCanvasRange(4, 1, 6)).toEqual({
            startIndex: 1,
            endIndex: 4,
            indices: [1, 2, 3, 4],
        });
    });

    it('clamps out-of-bounds values', () => {
        expect(normalizeCanvasRange(-5, 9, 3)).toEqual({
            startIndex: 0,
            endIndex: 2,
            indices: [0, 1, 2],
        });
    });

    it('returns null when there are no canvases', () => {
        expect(normalizeCanvasRange(0, 0, 0)).toBeNull();
    });
});

describe('buildPdfFilename', () => {
    it('uses the manifest URL tail and selected range', () => {
        expect(
            buildPdfFilename({
                manifestId: 'https://example.org/iiif/book-1/manifest.json',
                startIndex: 2,
                endIndex: 5,
            }),
        ).toBe('manifest-json-3-6.pdf');
    });

    it('prefers manifestLabel over manifestId when provided', () => {
        expect(
            buildPdfFilename({
                manifestId: 'https://example.org/iiif/book-1/manifest.json',
                manifestLabel: 'The Great Book of Examples',
                startIndex: 0,
                endIndex: 3,
            }),
        ).toBe('The-Great-Book-of-Examples-1-4.pdf');
    });

    it('falls back to manifestId when manifestLabel is null', () => {
        expect(
            buildPdfFilename({
                manifestId: 'https://example.org/iiif/book-1/manifest.json',
                manifestLabel: null,
                startIndex: 0,
                endIndex: 0,
            }),
        ).toBe('manifest-json-1-1.pdf');
    });

    it('falls back to manifestId when manifestLabel is empty', () => {
        expect(
            buildPdfFilename({
                manifestId: 'https://example.org/iiif/book-1/manifest.json',
                manifestLabel: '',
                startIndex: 0,
                endIndex: 0,
            }),
        ).toBe('manifest-json-1-1.pdf');
    });

    it('sanitizes special characters in manifestLabel', () => {
        expect(
            buildPdfFilename({
                manifestId: 'https://example.org/manifest.json',
                manifestLabel: 'Böök: A Title! (Vol. 3)',
                startIndex: 0,
                endIndex: 1,
            }),
        ).toBe('B-k-A-Title-Vol-3-1-2.pdf');
    });
});

describe('buildCoverSheetFields', () => {
    it('appends created timestamp and source URL after consumer fields', () => {
        expect(
            buildCoverSheetFields(
                {
                    title: 'Summary',
                    fields: [
                        { label: 'Repository', value: 'triiiceratops' },
                        { label: 'Collection', value: 'Example collection' },
                    ],
                },
                {
                    createdAt: new Date('2026-04-01T12:00:00Z'),
                    currentUrl: 'https://example.org/viewer?manifest=1',
                },
            ),
        ).toEqual([
            { label: 'Repository', value: 'triiiceratops' },
            { label: 'Collection', value: 'Example collection' },
            { label: 'Created', value: expect.any(String) },
            {
                label: 'Source URL',
                value: 'https://example.org/viewer?manifest=1',
            },
        ]);
    });

    it('omits source URL when not available', () => {
        expect(
            buildCoverSheetFields(
                {
                    fields: [{ label: 'Repository', value: 'triiiceratops' }],
                },
                {
                    createdAt: new Date('2026-04-01T12:00:00Z'),
                    currentUrl: null,
                },
            ),
        ).toEqual([
            { label: 'Repository', value: 'triiiceratops' },
            { label: 'Created', value: expect.any(String) },
        ]);
    });

    it('supports a single field object at runtime', () => {
        expect(
            buildCoverSheetFields(
                {
                    fields: {
                        label: 'Repository',
                        value: 'triiiceratops',
                    },
                } as any,
                {
                    createdAt: new Date('2026-04-01T12:00:00Z'),
                    currentUrl: null,
                },
            ),
        ).toEqual([
            { label: 'Repository', value: 'triiiceratops' },
            { label: 'Created', value: expect.any(String) },
        ]);
    });

    it('supports tuple entries at runtime', () => {
        expect(
            buildCoverSheetFields(
                {
                    fields: [['Repository', 'triiiceratops']],
                } as any,
                {
                    createdAt: new Date('2026-04-01T12:00:00Z'),
                    currentUrl: null,
                },
            ),
        ).toEqual([
            { label: 'Repository', value: 'triiiceratops' },
            { label: 'Created', value: expect.any(String) },
        ]);
    });

    it('supports object maps at runtime', () => {
        expect(
            buildCoverSheetFields(
                {
                    fields: {
                        Repository: 'triiiceratops',
                        Collection: 'Example collection',
                    },
                } as any,
                {
                    createdAt: new Date('2026-04-01T12:00:00Z'),
                    currentUrl: null,
                },
            ),
        ).toEqual([
            { label: 'Repository', value: 'triiiceratops' },
            { label: 'Collection', value: 'Example collection' },
            { label: 'Created', value: expect.any(String) },
        ]);
    });

    it('falls back to runtime fields when fields is missing', () => {
        expect(
            buildCoverSheetFields({} as any, {
                createdAt: new Date('2026-04-01T12:00:00Z'),
                currentUrl: null,
            }),
        ).toEqual([{ label: 'Created', value: expect.any(String) }]);
    });

    it('ignores unsupported field values at runtime', () => {
        expect(
            buildCoverSheetFields(
                {
                    fields: 'not-valid',
                } as any,
                {
                    createdAt: new Date('2026-04-01T12:00:00Z'),
                    currentUrl: null,
                },
            ),
        ).toEqual([{ label: 'Created', value: expect.any(String) }]);
    });
});

describe('buildImageRequestInit', () => {
    it('defaults image fetches to same-origin credentials', () => {
        expect(buildImageRequestInit()).toEqual({
            credentials: 'same-origin',
        });
    });

    it('allows consumers to opt into authenticated image requests', () => {
        expect(
            buildImageRequestInit({
                credentials: 'include',
                mode: 'cors',
            }),
        ).toEqual({
            credentials: 'include',
            mode: 'cors',
        });
    });
});

describe('extractOcrTextOverlays', () => {
    it('extracts supplementing text bodies with xywh targets', () => {
        expect(
            extractOcrTextOverlays([
                {
                    id: 'ocr-1',
                    motivation: 'supplementing',
                    body: {
                        type: 'TextualBody',
                        value: 'Selectable OCR line',
                        format: 'text/plain',
                    },
                    target: 'https://example.org/canvas/1#xywh=10,20,300,40',
                },
            ]),
        ).toEqual([
            {
                text: 'Selectable OCR line',
                x: 10,
                y: 20,
                width: 300,
                height: 40,
                coordinateSpace: 'image',
            },
        ]);
    });

    it('keeps canvas-space overlays in canvas space', () => {
        const [overlay] = extractOcrTextOverlays([
            {
                ...createOcrAnnotation('canvas text'),
                __triiiceratopsCanvas: { id: 'https://example.org/canvas/1' },
            },
        ]);

        expect(overlay.coordinateSpace).toBe('canvas');
    });

    it('supports target selectors and ignores non-supplementing annotations', () => {
        expect(
            extractOcrTextOverlays([
                {
                    id: 'ocr-2',
                    body: {
                        type: 'TextualBody',
                        value: 'Word level OCR',
                        purpose: 'supplementing',
                    },
                    target: {
                        source: 'https://example.org/canvas/1',
                        selector: {
                            type: 'FragmentSelector',
                            value: 'xywh=50,60,70,20',
                        },
                    },
                },
                {
                    id: 'comment-1',
                    motivation: 'commenting',
                    body: {
                        type: 'TextualBody',
                        value: 'Human comment',
                    },
                    target: 'https://example.org/canvas/1#xywh=1,2,3,4',
                },
            ]),
        ).toEqual([
            {
                text: 'Word level OCR',
                x: 50,
                y: 60,
                width: 70,
                height: 20,
                coordinateSpace: 'image',
            },
        ]);
    });

    it('supports legacy IIIF v2 text annotations using sc:painting', () => {
        expect(
            extractOcrTextOverlays([
                {
                    '@id': 'https://example.org/canvas/1/supplementing/t0',
                    motivation: 'sc:painting',
                    resource: {
                        '@type': 'cnt:ContentAsText',
                        format: 'text/plain',
                        chars: 'Legacy OCR line',
                    },
                    on: 'https://example.org/canvas/1#xywh=120,240,640,38',
                },
            ]),
        ).toEqual([
            {
                text: 'Legacy OCR line',
                x: 120,
                y: 240,
                width: 640,
                height: 38,
                coordinateSpace: 'image',
            },
        ]);
    });
});
