/**
 * `triiiceratops/image-export` — the shared, framework-neutral canvas
 * image-resolution and export toolkit consumed by first-party image plugins.
 */

export {
    buildIiifImageRequestUrl,
    getCanvasId,
    getCanvasLabel,
    getDeclaredCanvasDimensions,
    resolveAllCanvasImages,
    resolveCanvasImage,
    type ImageApiRotation,
    type ResolvedCanvasImage,
} from './utils/resolveCanvasImage.js';

export {
    applyImageAdjustments,
    buildRelativeSizeOptions,
    clampCompositeSize,
    composeImages,
    downloadBlob,
    fetchExportImageBlob,
    fetchImageBlob,
    getCompositeImageAdjustments,
    getCompositeImagePlacement,
    getResolvedImageExportUrl,
    isCrossOriginImageFailure,
    isLevel0ImageService,
    loadImageElement,
    needsClientSideAdjustment,
    resolveExportSizeOptions,
    sanitizeFilenamePart,
    type ComposeImageEntry,
    type ExportSizeOption,
} from './utils/imageExport.js';

export {
    canvasPointToImagePoint,
    imagePointToCanvasPoint,
    transformAnnotationToCanvasSpace,
    transformAnnotationToImageSpace,
    type CanvasImageSpaceDimensions,
} from './utils/canvasImageSpace.js';

export {
    DEFAULT_POINT_DIAMETER,
    POINT_SIZE_TOKEN,
    observePointDiameter,
} from './utils/pointMarker.js';

// Omitting the `gap` option gives the viewer's own spacing, which is why no
// gap constant is exported alongside it.
export { getCanvasDisplayLayouts } from './components/canvasLayout.js';

export { getVisibleCanvasEntries } from './components/viewerControls.js';

export { parseAnnotation } from './utils/annotationAdapter.js';

export { getThumbnailSrc } from './utils/getThumbnailSrc.js';

// Also exported from `triiiceratops` itself; here so a plugin can ask it
// without importing the root entry into its IIFE.
export type { ChoiceSelection } from './utils/paintingBodies.js';
export {
    isUnsupportedCanvas,
    isUnsupportedCanvasFor,
} from './utils/paintingBodies.js';

export { getPaintingAnnotations } from './utils/iiifParsing.js';

export { resolveLanguageValue } from './utils/languageMap.js';
