// Framework-neutral entry: nothing reachable from here needs the optional
// `svelte` peer at runtime or type-check time. The constructible state lives
// in `./svelte.ts`; `ViewerState` stays here as a type only.
export type {
    CompanionPhase,
    ViewerState,
    ViewerStateSnapshot,
} from './state/viewer.js';
export type {
    SearchHit,
    ImageFetch,
    SearchProvider,
    SearchProviderContext,
    SearchResultGroup,
    ViewerConfig,
} from './types/config.js';

export type {
    PluginMenuButton,
    PluginPanel,
    PluginFlyout,
    PluginUiTarget,
} from './types/plugin.js';

// The ONE plugin path in 1.0, owned as types by core.
export type {
    Selector,
    ViewerSelectors,
    PluginStyleService,
    PluginLocaleService,
    LocaleCatalog,
    IconDescriptor,
    PluginIcon,
    PluginUiService,
    PluginSurface,
    PluginContext,
    PublishedState,
    PublishedStateClassification,
    PluginView,
    PluginHost,
    PluginActivation,
    SdkPluginMeta,
    SdkPlugin,
    PluginErrorPhase,
    PluginError,
    PluginErrorReport,
} from './types/plugin.js';
export {
    SDK_PLUGIN_KIND,
    isSdkPlugin,
    PLUGIN_ERROR_EVENT,
} from './types/plugin.js';

// Kept beside their subtypes so a consumer never imports a supertype from a
// different entry than its subtype.
export type {
    SelectorSource,
    SourceSelectors,
} from './state/selectors/runtime.js';

// Structured viewer-failure channel, mirroring the `pluginerror` shape.
export type {
    ViewerError,
    ViewerErrorScope,
    ViewerErrorSeverity,
    ViewerErrorReporter,
} from './types/viewerError.js';
export { VIEWER_ERROR_EVENT } from './types/viewerError.js';

// Canvas space and screen space cross this boundary; image space is
// core-internal and never does.
export type {
    CanvasSize,
    ContainerSize,
    ImageAdjustments,
    ViewportBox,
    ViewportInset,
    ViewportPoint,
    ViewportRotation,
} from './types/viewport.js';
export {
    NEUTRAL_IMAGE_ADJUSTMENTS,
    ZERO_VIEWPORT_INSET,
    imageAdjustmentsToCssFilter,
    isNeutralImageAdjustments,
} from './types/viewport.js';

// Types only — the registry is core's, reached through
// `ViewerState.registerPaintLayer`.
export type {
    PaintCanvasPlacement,
    PaintFrame,
    PaintLayer,
    PaintLayerDraw,
    PaintTransform,
} from './renderer/paintLayers.js';

// Types only — the registry is core's, reached through
// `ViewerState.registerOverlayLayer`.
export type { OverlayLayer } from './renderer/overlayLayers.js';

// Types only — the registry is core's, reached through
// `ViewerState.registerTransportChrome`.
export type {
    TransportChrome,
    TransportChromeIcons,
    TransportChromeLabels,
    TransportChromePort,
    TransportChromeView,
} from './state/transportChrome.js';

// The custom element's state bridge: the getter-only `viewerState` property
// paired with the `viewerstateavailable` lifecycle event.
export type { TriiiceratopsViewerElement } from './types/viewerElement.js';
export { VIEWER_STATE_AVAILABLE_EVENT } from './types/viewerElement.js';

// Production is quiet by default; enable via `ViewerConfig.debug`.
export type { Logger, LogLevel, LogSink } from './logging/logger.js';
export { logger, configureLogging, isDebugEnabled } from './logging/logger.js';

// Core's declared plugin-compatibility surface.
export { CORE_VERSION, pluginApiVersion, capabilities } from './plugin/api.js';

// Exported so the SDK test kit builds the real surface over a headless state.
export { createPluginSurface } from './plugin/surface.js';

// Every canvas handed out is raw IIIF Canvas JSON, v2 or v3 as authored — no
// wrapper, no accessors, typed `any`. Read it with the version-neutral helpers
// below (and `resolveCanvasImage` et al. from `triiiceratops/image-export`)
// rather than branching on version.
export {
    getContainerType,
    getPaintingAnnotations,
} from './utils/iiifParsing.js';
export type { IiifContainerType } from './utils/iiifParsing.js';
export { parseIiifTime, formatMediaTime } from './utils/iiifTime.js';

// So a Svelte or vanilla consumer can name the `initialCanvasRegion` type.
export type { CanvasRegion } from './utils/contentState.js';

// For a host that needs the view target itself (inspect a drop/paste, route on
// it). Pure and network-free.
export type {
    ContentStateChoice,
    ContentStateTarget,
} from './utils/contentState.js';
export {
    captureViewTarget,
    parseContentState,
    serializeContentState,
} from './utils/contentState.js';

// `isUnsupportedCanvas` is the whole "is this canvas mine to claim" rule,
// including its collapse: a canvas painting nothing at all is not claimable,
// and one with even one image body is core's. Exported because the claimant
// asks core's own painting question — two implementations would drift apart.
export type { ChoiceSelection } from './utils/paintingBodies.js';
export {
    isImageBody,
    isUnsupportedCanvas,
    isUnsupportedCanvasFor,
    paintingBodyAlternatives,
} from './utils/paintingBodies.js';

// Whether core paints a canvas's `placeholderCanvas`/`accompanyingCanvas` —
// core's own resolution, so a second derivation cannot drift from it.
export type { CompanionProperty } from './renderer/companionCanvases.js';
export { companionPaintable } from './renderer/companionCanvases.js';

// Structures (TOC) exports
export type { StructureNode } from './utils/structures.js';

export type { CollectionItem } from './utils/collections.js';

export type { ThemeConfig, BuiltInTheme } from './theme/types.js';
export { BUILTIN_THEMES } from './theme/types.js';
export {
    applyTheme,
    applyBuiltInTheme,
    applyThemeConfig,
    clearThemeConfig,
    isBuiltInTheme,
    parseThemeConfig,
} from './theme/themeManager.js';
export { hexToOklch, normalizeColor } from './theme/colorUtils.js';
