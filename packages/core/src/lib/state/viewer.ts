import { once } from '../utils/once.js';
import {
    computed,
    defineSignalProps,
    effect,
    effectRoot,
    signal,
    syncEffect,
    TrackedMap,
    TrackedSet,
    untrack,
} from '../reactive.js';
import { manifestsState } from './manifests.js';
import { takeManifestRequest } from './earlyManifestRequest.js';
import { registerViewStability } from './viewStability.js';
import { NOTIFYING_MEMBERS } from '../generated/notifyingMembers.js';
import { language } from './i18n.js';
import { logger, isDebugEnabled } from '../logging/logger.js';
import type {
    ViewerError,
    ViewerErrorReporter,
    ViewerErrorScope,
} from '../types/viewerError.js';
import type { RendererPort } from '../renderer/rendererPort.js';
import { isRendererPort } from '../renderer/rendererPortBrand.js';
import {
    createPaintLayerRegistry,
    type PaintLayer,
    type RegisteredPaintLayer,
} from '../renderer/paintLayers.js';
import {
    createOverlayLayerRegistry,
    type OverlayLayer,
    type RegisteredOverlayLayer,
} from '../renderer/overlayLayers.js';
import {
    createTransportChromeRegistry,
    type RegisteredTransportChrome,
    type TransportChrome,
} from './transportChrome.js';
import { ZOOM_PER_CLICK as DEFAULT_ZOOM_PER_CLICK } from '../renderer/rendererDefaults.js';
import {
    NEUTRAL_IMAGE_ADJUSTMENTS,
    ZERO_VIEWPORT_INSET,
    type CanvasSize,
    type ContainerSize,
    type ImageAdjustments,
    type ViewportBox,
    type ViewportInset,
    type ViewportPoint,
    type ViewportRotation,
} from '../types/viewport.js';
import type {
    BarMenu,
    ImageFetch,
    PluginUiConfig,
    RequestConfig,
    SearchProvider,
    SearchResultGroup,
    ViewerConfig,
} from '../types/config.js';
import type {
    PluginMenuButton,
    PluginPanel,
    PluginFlyout,
    PluginMountThunk,
    PluginUiTarget,
    IconDescriptor,
} from '../types/plugin.js';
import {
    tableOfContentsRanges,
    type StructureNode,
} from '../utils/structures.js';
import { collectManifestLocales } from '../utils/manifestLocales.js';
import {
    isCollection,
    parseCollection,
    getCollectionLabel,
    getCollectionThumbnail,
    sortCollectionItems,
    type CollectionItem,
} from '../utils/collections.js';
import { collectCanvasAnnotations } from '../utils/canvasAnnotations.js';
import {
    buildSearchAnnotations,
    discoverSearchService,
    parseSearchResponse,
} from '../utils/iiifSearch.js';
import type { CanvasRegion } from '../utils/contentState.js';
import { parseIiifSelectorTime, parseIiifTime } from '../utils/iiifTargets.js';
import type { IiifTemporalFragment } from '../utils/iiifTime.js';
import {
    findCanvasById,
    findCanvasIndexById,
    getAnnotationId,
    getCanvasId,
    getReferenceId,
    getResourceId,
    sameCanvasId,
} from '../utils/iiifIds.js';
import { getPagedCanvasGroups } from '../components/viewerControls.js';
import { getThumbnailSrc } from '../utils/getThumbnailSrc.js';
import { toBehaviorList } from '../utils/iiifParsing.js';

export type TemporalOffset = IiifTemporalFragment & { canvasId: string };
export type CompanionPhase = 'none' | 'placeholder' | 'accompanying';
const COMPANION_PHASES: readonly string[] = [
    'none',
    'placeholder',
    'accompanying',
];
const VIEWING_DIRS = [
    'left-to-right',
    'right-to-left',
    'top-to-bottom',
    'bottom-to-top',
] as const;
const SEARCH_FAILED = 'Search request failed.';
const INSET_EDGES = ['top', 'right', 'bottom', 'left'] as const;

interface PluginUiEntry {
    open: boolean;
    visible: boolean;
    available: boolean;
    target: PluginUiTarget;
    position: 'left' | 'right' | 'bottom' | 'overlay';
}

const MIRRORED_PANEL_OPEN = [
    ['gallery', 'showThumbnailGallery'],
    ['search', 'showSearchPanel'],
    ['information', 'showMetadataPanel'],
    ['structures', 'showStructuresPanel'],
    ['collection', 'showCollectionPanel'],
] as const;

export interface ViewerStateSnapshot {
    manifestId: string | null;
    canvasId: string | null;
    currentCanvasIndex: number;
    showAnnotations: boolean;
    showInformationPanel: boolean;
    showThumbnailGallery: boolean;
    showSearchPanel: boolean;
    showStructuresPanel: boolean;
    toolbarOpen: boolean;
    searchQuery: string;
    isFullScreen: boolean;
    dockSide: string;
    viewingMode: 'individuals' | 'paged' | 'continuous';
    viewingDirection:
        | 'left-to-right'
        | 'right-to-left'
        | 'top-to-bottom'
        | 'bottom-to-top';
    preserveCanvasScale: boolean;
    galleryExpanded: boolean;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
    !!v &&
    typeof v === 'object' &&
    Object.getPrototypeOf(v) === Object.prototype;

function copyPlain<T>(v: T): T {
    if (Array.isArray(v)) return v.map(copyPlain) as T;
    if (!isPlainObject(v)) return v;
    const out: Record<string, unknown> = {};
    for (const k in v) out[k] = copyPlain(v[k]);
    return out as T;
}

export class ViewerState {
    declare manifestId: string | null;
    declare canvasId: string | null;
    declare showAnnotations: boolean;
    declare showThumbnailGallery: boolean;
    declare toolbarOpen: boolean;
    declare openMenu: BarMenu | null;
    declare isFullScreen: boolean;
    declare showMetadataPanel: boolean;
    declare showCanvasInfo: boolean;
    declare showStructuresPanel: boolean;
    declare initialCanvasRegion: CanvasRegion | null;
    declare temporalOffset: TemporalOffset | null;
    declare navigationRegion: (CanvasRegion & { canvasId: string }) | null;
    declare dockSide: string;
    declare visibleAnnotationIds: Set<string>;
    declare annotationVisibilityTouched: boolean;
    declare hoveredAnnotationId: string | null;
    declare activeAnnotationId: string | null;
    declare tileSourceError:
        | { type: 'auth' }
        | { type: 'load'; message?: string; details?: string }
        | null;
    declare selectedSequenceIndex: number;
    declare collectionId: string | null;
    declare collectionLabel: string;
    declare collectionThumbnail: string;
    declare collectionItems: CollectionItem[];
    declare showCollectionPanel: boolean;
    declare private _viewingDirection:
        | 'left-to-right'
        | 'right-to-left'
        | 'top-to-bottom'
        | 'bottom-to-top';
    #cfgSig = signal<ViewerConfig>({});
    #cfgVer = signal(0);
    #cfgProxy: ViewerConfig | null = null;
    #cfgRaw: ViewerConfig | null = null;
    #cfgProxies = new WeakMap<object, object>();
    #wrapCfg<T extends object>(obj: T): T {
        const hit = this.#cfgProxies.get(obj);
        if (hit) return hit as T;
        const ver = this.#cfgVer;
        const proxy = new Proxy(obj, {
            get: (t, k, r) => {
                ver.get();
                const v = Reflect.get(t, k, r);
                return isPlainObject(v) ? this.#wrapCfg(v) : v;
            },
            set: (t, k, v, r) => {
                if (Object.is(Reflect.get(t, k, r), v)) return true;
                const ok = Reflect.set(t, k, v, r);
                ver.set(ver.peek() + 1);
                return ok;
            },
            deleteProperty: (t, k) => {
                if (!Reflect.has(t, k)) return true;
                const ok = Reflect.deleteProperty(t, k);
                ver.set(ver.peek() + 1);
                return ok;
            },
        });
        this.#cfgProxies.set(obj, proxy);
        return proxy;
    }
    get config(): ViewerConfig {
        const raw = this.#cfgSig.get();
        if (raw !== this.#cfgRaw) {
            this.#cfgRaw = raw;
            this.#cfgProxy =
                raw && typeof raw === 'object' ? this.#wrapCfg(raw) : raw;
        }
        return this.#cfgProxy!;
    }
    set config(v: ViewerConfig) {
        this.#cfgRaw = null;
        // The viewer writes into its config; the host's object stays untouched.
        this.#cfgSig.set(copyPlain(v));
    }
    declare searchProvider: SearchProvider | null;
    declare imageFetch: ImageFetch | null;
    declare manifestRequestConfig: RequestConfig | undefined;
    declare activeLocale: string;
    declare _localeOverride: string | null;
    declare private _viewingMode: 'individuals' | 'paged' | 'continuous';
    declare pagedOffset: number;
    declare galleryExpanded: boolean;
    declare visibleCanvasIds: string[];
    declare rendererReady: boolean;
    declare imageAdjustments: ImageAdjustments;
    declare viewportRotation: ViewportRotation;
    declare viewportInset: ViewportInset;
    declare chromeInset: ViewportInset;
    declare paintLayerRevision: number;
    declare overlayLayerRevision: number;
    declare transportChromeRevision: number;
    declare startCanvasId: string | null;
    declare searchQuery: string;
    declare pendingSearchQuery: string | null;
    declare searchResults: SearchResultGroup[];
    declare isSearching: boolean;
    declare showSearchPanel: boolean;
    declare searchAnnotations: any[];
    declare pluginMenuButtons: PluginMenuButton[];
    declare pluginPanels: PluginPanel[];
    declare pluginFlyouts: PluginFlyout[];
    declare annotationEditBus: {
        requestEdit: (annotationId: string) => void;
        activeEditAnnotationId: string | null;
    };

    userAnnotations: Map<string, any[]> = new TrackedMap();
    loadedManifestIds: Set<string> = new TrackedSet();
    selectedChoices: Map<string, string> = new TrackedMap();
    private companionPhases = new TrackedMap<string, CompanionPhase>();
    private pluginUiState = new TrackedMap<string, PluginUiEntry>();
    private publishedPluginStates = new TrackedMap<string, unknown>();

    #fallbackChoices = new TrackedMap<string, string>();
    #claimed = new TrackedMap<string, string>();
    #hydId = 0;
    #vmUser = false;
    #evtTarget: EventTarget | null = null;
    #preEvents: string[] = [];
    #errRep: ViewerErrorReporter | null = null;
    #port: RendererPort | null = null;
    #tickPort: RendererPort | null = null;
    #frameL = new Set<() => void>();
    #tapL = new Set<(p: ViewportPoint) => void>();
    #keyL = new Set<(e: KeyboardEvent) => void>();
    #unsubF: (() => void) | null = null;
    #unsubT: (() => void) | null = null;
    #unsubK: (() => void) | null = null;
    #annotMemo: string[] = [];
    #startTime: IiifTemporalFragment | null = null;
    #el: HTMLElement | null = null;
    #subL: Array<{ listener: () => void; onError?: (e: unknown) => void }> = [];
    #stopSub: (() => void) | null = null;

    #paintReg = createPaintLayerRegistry({
        onChange: () => {
            this.paintLayerRevision += 1;
        },
        onRefused: (m) => logger.warn(m),
    });
    #ovlReg = createOverlayLayerRegistry({
        onChange: () => {
            this.overlayLayerRevision += 1;
        },
        onRefused: (m) => this.#refuse('plugin', 'overlay-layer-refused', m),
        isKnownPlugin: (id) => this.pluginUiState.has(id),
    });
    #trReg = createTransportChromeRegistry({
        onChange: () => {
            this.transportChromeRevision += 1;
        },
        onRefused: (m) => this.#refuse('plugin', 'transport-chrome-refused', m),
        isKnownPlugin: (id) => this.pluginUiState.has(id),
    });

    private static readonly WATCHED_MEMBERS: readonly string[] =
        NOTIFYING_MEMBERS;

    constructor(
        initialManifestId: string | null = null,
        initialCanvasId: string | null = null,
    ) {
        this.manifestId = initialManifestId || null;
        this.canvasId = initialCanvasId || null;
        registerViewStability(this, () => !!this.#port?.isViewStable());
        if (this.manifestId) {
            manifestsState.fetchManifest(
                this.manifestId,
                this.manifestRequestConfig,
            );
        }
    }

    get isGalleryDockedBottom(): boolean {
        return this.dockSide === 'bottom';
    }
    get isGalleryDockedRight(): boolean {
        return this.dockSide === 'right';
    }
    #cToggle = computed(() => this.config.showToggle ?? true);
    #cNav = computed(() => this.config.showCanvasNav ?? true);
    #cZoom = computed(() => this.config.showZoomControls ?? true);
    #cScale = computed(() => this.config.preserveCanvasScale ?? false);
    #cGal = computed(() => this.config.gallery?.size ?? 100);
    get showToggle() {
        return this.#cToggle.get();
    }
    get showCanvasNav() {
        return this.#cNav.get();
    }
    get showZoomControls() {
        return this.#cZoom.get();
    }
    get preserveCanvasScale() {
        return this.#cScale.get();
    }
    get galleryExtent() {
        return this.#cGal.get();
    }
    get viewingDirection() {
        return this._viewingDirection;
    }
    set viewingDirection(
        v:
            | 'left-to-right'
            | 'right-to-left'
            | 'top-to-bottom'
            | 'bottom-to-top',
    ) {
        this._viewingDirection = v;
        this.config.viewingDirection = v;
    }
    get viewingMode() {
        return this._viewingMode;
    }
    set viewingMode(v: 'individuals' | 'paged' | 'continuous') {
        this._viewingMode = v;
        this.config.viewingMode = v;
    }

    #uKey = (m: string, c: string) => `${m}::${c}`;

    setUserAnnotations(
        manifestId: string,
        canvasId: string,
        annotations: any[],
    ): void {
        if (this.annotationVisibilityTouched) {
            const shown = new Set(
                this.getUserAnnotations(manifestId, canvasId).map(
                    getAnnotationId,
                ),
            );
            const added = annotations
                .map(getAnnotationId)
                .filter((id): id is string => !!id && !shown.has(id));
            if (added.length) {
                this.visibleAnnotationIds = new TrackedSet([
                    ...this.visibleAnnotationIds,
                    ...added,
                ]);
            }
        }
        this.userAnnotations.set(this.#uKey(manifestId, canvasId), annotations);
    }
    clearUserAnnotations(manifestId: string, canvasId: string): void {
        this.userAnnotations.delete(this.#uKey(manifestId, canvasId));
    }
    getUserAnnotations(manifestId: string, canvasId: string): any[] {
        return this.userAnnotations.get(this.#uKey(manifestId, canvasId)) ?? [];
    }
    getAnnotations(
        manifestId: string,
        canvasId: string,
        sourceId?: string,
    ): any[] {
        const list = manifestsState.getAnnotations(
            manifestId,
            canvasId,
            sourceId,
        );
        if (sourceId) return list;
        return [
            ...list,
            ...this.getUserAnnotations(manifestId, canvasId).map((a) =>
                a && typeof a === 'object'
                    ? { ...a, __triiiceratopsAnnotationOrigin: 'user' }
                    : a,
            ),
        ];
    }
    getCanvases(manifestId: string, sequenceIndex = 0): any[] {
        return manifestsState.getCanvases(manifestId, sequenceIndex);
    }
    async ensureCanvasAnnotations(
        manifestId: string,
        canvasId: string,
        sourceId?: string,
    ): Promise<any[]> {
        await manifestsState.ensureCanvasAnnotations(
            manifestId,
            canvasId,
            sourceId,
        );
        return this.getAnnotations(manifestId, canvasId, sourceId);
    }
    isManifestReady(manifestId: string): boolean {
        return this.loadedManifestIds.has(manifestId);
    }

    showVisibleCanvasAnnotations() {
        if (!this.manifestId) return this.#resetAnnoVis();
        const ids: string[] = [];
        for (const entry of collectCanvasAnnotations({
            manifestId: this.manifestId,
            canvasIds: this.annotatableCanvasIds,
            getAnnotations: (m, c) => this.getAnnotations(m, c),
            searchAnnotations: this.searchAnnotations,
        })) {
            for (const a of entry.annotations) {
                const id = getAnnotationId(a);
                if (id && !entry.searchHitIds.has(id)) ids.push(id);
            }
        }
        this.#resetAnnoVis(ids);
    }
    #resetAnnoVis(ids: string[] = []) {
        this.annotationVisibilityTouched = false;
        this.visibleAnnotationIds = new TrackedSet(ids);
    }
    #setAnnoOpen(open: boolean) {
        this.showAnnotations = open;
        if (open) this.showVisibleCanvasAnnotations();
        else this.#resetAnnoVis();
    }

    setEventTarget(target: EventTarget): void {
        this.#evtTarget = target;
        const pending = this.#preEvents.splice(0);
        if (pending.length) {
            queueMicrotask(() => {
                for (const name of pending) this.dispatchStateChange(name);
            });
        }
    }
    setErrorReporter(reporter: ViewerErrorReporter | null): void {
        this.#errRep = reporter;
    }
    #refuse(
        scope: ViewerErrorScope,
        code: string,
        message: string,
        extra?: Pick<ViewerError, 'error' | 'detail'>,
    ): void {
        if (extra?.error !== undefined) logger.warn(message, extra.error);
        else logger.warn(message);
        this.#errRep?.({ severity: 'warning', scope, code, message, ...extra });
    }

    getSnapshot(): ViewerStateSnapshot {
        return {
            manifestId: this.manifestId,
            canvasId: this.canvasId,
            currentCanvasIndex: this.currentCanvasIndex,
            showAnnotations: this.showAnnotations,
            showInformationPanel: this.showMetadataPanel,
            showThumbnailGallery: this.showThumbnailGallery,
            showSearchPanel: this.showSearchPanel,
            showStructuresPanel: this.showStructuresPanel,
            toolbarOpen: this.toolbarOpen,
            searchQuery: this.searchQuery,
            isFullScreen: this.isFullScreen,
            dockSide: this.dockSide,
            viewingMode: this.viewingMode,
            viewingDirection: this.viewingDirection,
            preserveCanvasScale: this.preserveCanvasScale,
            galleryExpanded: this.galleryExpanded,
        };
    }

    private dispatchStateChange(eventName = 'statechange'): void {
        if (isDebugEnabled()) {
            logger.debug(
                `Dispatching ${eventName}`,
                JSON.stringify(this.getSnapshot()),
            );
        }
        if (!this.#evtTarget) {
            if (this.#preEvents.length < 32) this.#preEvents.push(eventName);
            return;
        }
        queueMicrotask(() => {
            this.#evtTarget?.dispatchEvent(
                new CustomEvent(eventName, {
                    detail: this.getSnapshot(),
                    bubbles: true,
                    composed: true,
                }),
            );
        });
    }

    get manifestEntry() {
        return this.manifestId
            ? manifestsState.getManifestEntry(this.manifestId)
            : null;
    }
    #canvases = computed(() =>
        this.manifestId
            ? manifestsState.getCanvases(
                  this.manifestId,
                  this.selectedSequenceIndex,
              )
            : [],
    );
    get canvases() {
        return this.#canvases.get();
    }
    get sequenceCount() {
        return this.manifestId
            ? manifestsState.getSequenceCount(this.manifestId)
            : 0;
    }
    #curIdx = computed(() =>
        this.canvasId
            ? findCanvasIndexById(this.#canvases.get(), this.canvasId)
            : -1,
    );
    get currentCanvasIndex() {
        return this.#curIdx.get();
    }
    #pagedGroups = computed(() =>
        getPagedCanvasGroups(this.#canvases.get(), this.pagedOffset),
    );
    #pagedGroupIdx(): number {
        const idx = this.#curIdx.get();
        return this.viewingMode === 'paged' && idx >= 0
            ? this.#pagedGroups
                  .get()
                  .findIndex((g) => idx >= g.startIndex && idx <= g.endIndex)
            : -1;
    }
    #gotoGroup(gi: number) {
        const id = this.#pagedGroups.get()[gi]?.entries[0]?.canvasId;
        if (id && id !== this.canvasId) this.setCanvas(id);
    }
    #step(d: 1 | -1) {
        if (this.viewingMode === 'paged') {
            return this.#gotoGroup(this.#pagedGroupIdx() + d);
        }
        const id = getCanvasId(this.canvases[this.currentCanvasIndex + d]);
        if (id) this.setCanvas(id);
    }
    get hasNext() {
        const i = this.#curIdx.get();
        if (i < 0) return false;
        if (this.viewingMode === 'paged') {
            const g = this.#pagedGroupIdx();
            return g >= 0 && g < this.#pagedGroups.get().length - 1;
        }
        return i < this.#canvases.get().length - 1;
    }
    get hasPrevious() {
        const i = this.#curIdx.get();
        return i < 0
            ? false
            : this.viewingMode === 'paged'
              ? this.#pagedGroupIdx() > 0
              : i > 0;
    }
    nextCanvas() {
        if (this.hasNext) this.#step(1);
    }
    previousCanvas() {
        if (this.hasPrevious) this.#step(-1);
    }

    get annotatableCanvasIds(): string[] {
        const scope = this.visibleCanvasIds.length
            ? this.visibleCanvasIds
            : this.canvasId
              ? [this.canvasId]
              : [];
        if (!this.#claimed.size) return scope;
        const filtered = scope.filter((id) => !this.#claimed.has(id));
        const prev = this.#annotMemo;
        if (
            prev.length === filtered.length &&
            prev.every((id, i) => id === filtered[i])
        ) {
            return prev;
        }
        return (this.#annotMemo = filtered);
    }

    attachRenderer(port: RendererPort): () => void {
        if (!isRendererPort(port)) {
            logger.warn('attachRenderer: foreign port ignored.');
            return () => {};
        }
        this.#port = port;
        port.applyImageAdjustments(this.imageAdjustments);
        port.applyRotation(this.viewportRotation);
        this.#syncFrame();
        this.#unsubT?.();
        this.#unsubT = port.onTap((p) => {
            for (const l of [...this.#tapL]) l(p);
        });
        this.#unsubK?.();
        this.#unsubK = port.onKey((e) => {
            for (const l of [...this.#keyL]) l(e);
        });
        this.rendererReady = true;
        return once(() => {
            if (this.#port !== port) return;
            this.#port = null;
            this.#syncFrame();
            this.#unsubT?.();
            this.#unsubT = null;
            this.#unsubK?.();
            this.#unsubK = null;
            this.rendererReady = false;
        });
    }
    subscribeSurfaceTap(l: (p: ViewportPoint) => void): () => void {
        this.#tapL.add(l);
        return once(() => this.#tapL.delete(l));
    }
    subscribeSurfaceKey(l: (e: KeyboardEvent) => void): () => void {
        this.#keyL.add(l);
        return once(() => this.#keyL.delete(l));
    }
    subscribeFrame(l: () => void): () => void {
        this.#frameL.add(l);
        this.#syncFrame();
        return once(() => {
            this.#frameL.delete(l);
            this.#syncFrame();
        });
    }
    #syncFrame(): void {
        const want = this.#frameL.size > 0 ? this.#port : null;
        if (want === this.#tickPort) return;
        this.#unsubF?.();
        this.#unsubF = null;
        this.#tickPort = want;
        if (want) {
            this.#unsubF = want.onFrame(() => {
                for (const l of [...this.#frameL]) {
                    try {
                        l();
                    } catch (e) {
                        logger.error('viewer frame listener failed', e);
                    }
                }
            });
        }
    }

    subscribeSettled(
        listener: () => void,
        options?: { playing?: number },
    ): () => void {
        const picks = () =>
            this.visibleCanvasIds
                .map((id) => this.selectedChoices.get(id) ?? '')
                .join(' ');
        const viewOf = () => {
            const b = this.viewportBounds;
            return b && this.#port?.isViewStable()
                ? `${this.canvasId} ${this.viewportRotation} ${b.x} ${b.y} ${b.width} ${b.height} ${picks()}`
                : '';
        };
        let restedAt = 0;
        const playheadAt = () => {
            const p = this.transportChrome[0]?.view();
            return p?.present ? (p.paused ? p.currentTime : restedAt) : 0;
        };
        let settledView = untrack(viewOf);
        let settledAt = (restedAt = untrack(playheadAt));
        let quiet: ReturnType<typeof setTimeout> | undefined;
        let calledAt = 0;
        let playingSince = 0;
        let stopped = false;

        const settle = () => {
            const v = viewOf();
            if (stopped || !v) return;
            if (v !== settledView && !quiet) restedAt = playheadAt();
            if (v === settledView && restedAt === settledAt) return;
            settledView = v;
            settledAt = restedAt;
            calledAt = Date.now();
            listener();
        };
        const every = (options?.playing ?? 0) * 1000;
        const onPlay = () => {
            clearTimeout(quiet);
            quiet = undefined;
            const p = this.transportChrome[0]?.view();
            if (p?.present && !p.paused) {
                playingSince ||= Date.now();
                if (
                    every &&
                    Date.now() - Math.max(calledAt, playingSince) >= every
                ) {
                    restedAt = p.currentTime;
                    settle();
                }
                return;
            }
            playingSince = 0;
            if (playheadAt() !== restedAt) {
                quiet = setTimeout(() => {
                    quiet = undefined;
                    restedAt = playheadAt();
                    settle();
                }, 200);
            }
        };
        const stopPlay = effectRoot(() => {
            syncEffect(() => {
                void this.transportChromeRevision;
                return untrack(() => {
                    onPlay();
                    return this.transportChrome[0]?.subscribe(onPlay);
                });
            });
            effect(() => {
                void picks();
                queueMicrotask(settle);
            });
        });
        const stopFrame = this.subscribeFrame(settle);
        return once(() => {
            stopped = true;
            stopFrame();
            stopPlay();
            clearTimeout(quiet);
        });
    }

    registerPaintLayer(layer: PaintLayer): () => void {
        return this.#paintReg.register(layer);
    }
    get paintLayers(): readonly RegisteredPaintLayer[] {
        return this.#paintReg.layers;
    }
    registerOverlayLayer(layer: OverlayLayer): () => void {
        return this.#ovlReg.register(layer);
    }
    get overlayLayers(): readonly RegisteredOverlayLayer[] {
        return this.#ovlReg.layers;
    }
    registerTransportChrome(chrome: TransportChrome): () => void {
        return this.#trReg.register(chrome);
    }
    get transportChrome(): readonly RegisteredTransportChrome[] {
        return this.#trReg.entries;
    }

    get claimedCanvases(): ReadonlyMap<string, string> {
        return this.#claimed;
    }
    #refuseClaim = (msg: string) =>
        this.#refuse('plugin', 'canvas-claim-refused', msg);
    #requireClaimant(op: string, cid: string, pid: string) {
        const canvas = typeof cid === 'string' ? cid.trim() : '';
        const owner = typeof pid === 'string' ? pid.trim() : '';
        if (!canvas || !owner) {
            this.#refuseClaim(`${op}: empty canvas or plugin id.`);
            return null;
        }
        if (!this.pluginUiState.has(owner)) {
            this.#refuseClaim(
                `${op} "${canvas}" from "${owner}": not a plugin of this viewer.`,
            );
            return null;
        }
        return { canvas, owner, held: this.#claimed.get(canvas) };
    }
    claimCanvas(canvasId: string, pluginId: string): () => void {
        const c = this.#requireClaimant('claimCanvas', canvasId, pluginId);
        if (!c) return () => {};
        if (c.held !== undefined) {
            this.#refuseClaim(
                `claimCanvas "${c.canvas}" from "${c.owner}": already claimed by "${c.held}".`,
            );
            return () => {};
        }
        this.#claimed.set(c.canvas, c.owner);
        return once(() => {
            if (this.#claimed.get(c.canvas) !== c.owner) return;
            this.#claimed.delete(c.canvas);
            this.companionPhases.delete(c.canvas);
        });
    }
    isCanvasClaimed(canvasId: string): boolean {
        return this.#claimed.has(canvasId);
    }
    setCompanionPhase(
        canvasId: string,
        pluginId: string,
        phase: CompanionPhase,
    ): void {
        const c = this.#requireClaimant(
            'setCompanionPhase',
            canvasId,
            pluginId,
        );
        if (!c) return;
        if (c.held !== c.owner) {
            return this.#refuseClaim(
                `setCompanionPhase "${c.canvas}" from "${c.owner}": not the claimant (${c.held ?? 'unclaimed'}).`,
            );
        }
        if (!COMPANION_PHASES.includes(phase)) {
            return this.#refuseClaim(
                `setCompanionPhase "${c.canvas}": unknown phase "${String(phase)}", expected ${COMPANION_PHASES.join('|')}.`,
            );
        }
        this.companionPhases.set(c.canvas, phase);
    }
    isPaintingCompanion(canvasId: string): boolean {
        const p = this.companionPhases.get(canvasId);
        return p === 'placeholder' || p === 'accompanying';
    }
    companionPhaseFor(canvasId: string): CompanionPhase | undefined {
        return this.companionPhases.get(canvasId);
    }

    #zpc(): number {
        const z = this.config?.renderer?.zoomPerClick;
        return typeof z === 'number' && Number.isFinite(z) && z > 1
            ? z
            : DEFAULT_ZOOM_PER_CLICK;
    }
    zoomIn(): void {
        this.#port?.zoomBy(this.#zpc());
    }
    zoomOut(): void {
        this.#port?.zoomBy(1 / this.#zpc());
    }
    holdZoom(d: number): void {
        this.#port?.holdZoom(d);
    }
    zoomTo(s: number): void {
        if (Number.isFinite(s) && s > 0) this.#port?.zoomTo(s);
    }
    panTo(c: ViewportPoint, cid?: string): void {
        this.#port?.panTo(c, cid);
    }
    fitBounds(b: ViewportBox, cid?: string): void {
        if (
            b &&
            [b.x, b.y, b.width, b.height].every(Number.isFinite) &&
            b.width > 0 &&
            b.height > 0
        ) {
            this.#port?.fitBounds(b, cid);
        }
    }
    fitCanvas(cid?: string): void {
        this.#port?.fitCanvas(cid);
    }
    fitView(): void {
        this.#port?.fitView();
    }
    setImageAdjustments(adj: Partial<ImageAdjustments>): void {
        const next = { ...this.imageAdjustments, ...adj };
        this.imageAdjustments = next;
        this.#port?.applyImageAdjustments(next);
    }
    setViewportInset(inset: Partial<ViewportInset>): void {
        const next = { ...this.viewportInset };
        for (const k of INSET_EDGES) {
            if (inset[k] !== undefined) next[k] = inset[k];
        }
        if (
            !INSET_EDGES.every((k) => Number.isFinite(next[k]) && next[k] >= 0)
        ) {
            logger.warn('setViewportInset: unusable edge:', next);
            return;
        }
        this.viewportInset = next;
    }
    setViewportRotation(rot: number): void {
        if (rot % 90 !== 0) {
            logger.warn('setViewportRotation: not a quarter turn:', rot);
            return;
        }
        const next = (((rot % 360) + 360) % 360) as ViewportRotation;
        this.viewportRotation = next;
        this.#port?.applyRotation(next);
    }
    resetViewportInset(): void {
        this.viewportInset = ZERO_VIEWPORT_INSET;
    }
    resetImageAdjustments(): void {
        this.imageAdjustments = NEUTRAL_IMAGE_ADJUSTMENTS;
        this.#port?.applyImageAdjustments(NEUTRAL_IMAGE_ADJUSTMENTS);
    }
    get viewportScale(): number {
        return this.#port?.getScale() ?? 0;
    }
    get viewportCentre(): ViewportPoint | null {
        return this.#port?.getCentre() ?? null;
    }
    get viewportBounds(): ViewportBox | null {
        return this.#port?.getVisibleBounds() ?? null;
    }
    canvasSize(cid?: string): CanvasSize | null {
        return this.#port?.getCanvasSize(cid) ?? null;
    }
    get containerSize(): ContainerSize {
        return this.#port?.getContainerSize() ?? { width: 0, height: 0 };
    }
    canvasToScreen(p: ViewportPoint, cid?: string): ViewportPoint | null {
        return this.#port?.canvasToScreen(p, cid) ?? null;
    }
    screenToCanvas(p: ViewportPoint, cid?: string): ViewportPoint | null {
        return this.#port?.screenToCanvas(p, cid) ?? null;
    }

    setSearchProvider(sp: SearchProvider | null): void {
        this.searchProvider = sp;
    }
    /**
     * Make the requests for image services' `info.json` and for tiles through
     * `fetcher`, or through the global `fetch` again with `null`. Setting a new
     * one retries images that were refused.
     */
    setImageFetch(fetcher: ImageFetch | null): void {
        this.imageFetch = fetcher;
        // The login cover unmounts the renderer, which is what asks again.
        if (untrack(() => this.tileSourceError?.type) === 'auth')
            this.tileSourceError = null;
    }
    setManifestRequestConfig(rc?: RequestConfig): void {
        this.manifestRequestConfig = rc;
    }
    async setManifestData(
        manifestId: string,
        manifestJson: any,
        options?: { canvasId?: string },
    ): Promise<void> {
        await this.#loadManifest(manifestId, options?.canvasId, {
            json: manifestJson,
        });
    }
    async setManifest(
        manifestId: string,
        options?: { requestConfig?: RequestConfig; canvasId?: string },
    ) {
        this.manifestRequestConfig = options?.requestConfig;
        let json: any;
        try {
            json = await (takeManifestRequest(this, manifestId) ??
                manifestsState.fetchResource(
                    manifestId,
                    this.manifestRequestConfig,
                ));
        } catch {
            await this.#loadManifest(manifestId, options?.canvasId);
            this.dispatchStateChange('manifestchange');
            return;
        }
        if (isCollection(json)) {
            this.collectionId = manifestId;
            this.collectionLabel = getCollectionLabel(json);
            this.collectionThumbnail = getCollectionThumbnail(json) || '';
            this.collectionItems = sortCollectionItems(parseCollection(json));
            const first = this.collectionItems.find(
                (i) => i.type === 'Manifest',
            );
            if (first) await this.#loadManifest(first.id, options?.canvasId);
            void this.#hydrateThumbs(manifestId);
        } else {
            this.collectionId = null;
            this.collectionLabel = '';
            this.collectionThumbnail = '';
            this.collectionItems = [];
            this.#hydId += 1;
            await this.#loadManifest(manifestId, options?.canvasId, { json });
        }
        this.dispatchStateChange('manifestchange');
    }
    async loadCollectionManifest(manifestId: string) {
        await this.#loadManifest(manifestId);
        this.dispatchStateChange('manifestchange');
    }
    async #loadManifest(
        manifestId: string,
        canvasId?: string,
        register?: { json: any },
    ) {
        this.startCanvasId = null;
        this.selectedSequenceIndex = 0;
        if (register) {
            manifestsState.registerManifest(manifestId, register.json);
            await Promise.resolve();
        } else {
            await manifestsState.fetchManifest(
                manifestId,
                this.manifestRequestConfig,
            );
        }
        this.manifestId = manifestId;
        this.loadedManifestIds.add(manifestId);
        if (canvasId) this.setCanvas(canvasId);
        this.#applyManifestSettings(manifestId);
        this.ensureInitialCanvasSelection();
    }
    private ensureInitialCanvasSelection() {
        const list = this.canvases;
        if (
            !list.length ||
            (this.canvasId && findCanvasIndexById(list, this.canvasId) >= 0)
        ) {
            return;
        }
        if (this.startCanvasId) {
            this.setCanvas(this.startCanvasId, this.#startTime);
        } else {
            const first = getCanvasId(list[0]);
            if (first) this.setCanvas(first);
        }
    }
    async #hydrateThumbs(collectionId: string) {
        const hid = ++this.#hydId;
        const items = this.collectionItems.filter(
            (i) => i.type === 'Manifest' && !i.thumbnail,
        );
        const stale = () =>
            this.collectionId !== collectionId || this.#hydId !== hid;
        let next = 0;
        const worker = async () => {
            while (next < items.length && !stale()) {
                const item = items[next++];
                try {
                    await manifestsState.fetchManifest(
                        item.id,
                        this.manifestRequestConfig,
                    );
                    if (stale()) return;
                    const first = manifestsState.getCanvases(item.id)[0];
                    const thumb = first ? getThumbnailSrc(first) : '';
                    if (thumb) {
                        item.thumbnail = thumb;
                        this.collectionItems = [...this.collectionItems];
                    }
                } catch {
                    // Best-effort thumbnail hydration
                }
            }
        };
        await Promise.all(
            Array.from({ length: Math.min(4, items.length) }, worker),
        );
    }
    #applyManifestSettings(manifestId: string) {
        const raw = manifestsState.getManifestEntry(manifestId)?.json;
        if (!raw) return;
        const seq = Array.isArray(raw.sequences) ? raw.sequences[0] : undefined;
        this.#startTime = null;
        const startId =
            (raw.start && getReferenceId(raw.start)) ||
            getReferenceId(seq?.startCanvas);
        if (startId) {
            const cid = startId.split('#')[0];
            if (
                manifestsState
                    .getCanvases(manifestId)
                    .some((c: any) => getCanvasId(c) === cid)
            ) {
                this.startCanvasId = cid;
                this.#startTime =
                    parseIiifSelectorTime(raw.start?.selector) ??
                    parseIiifTime(startId);
            }
        }
        const dir = seq?.viewingDirection || raw.viewingDirection;
        this.viewingDirection =
            dir && VIEWING_DIRS.includes(dir) ? dir : 'left-to-right';
        if (!this.#vmUser) {
            let b = [
                ...toBehaviorList(raw.behavior),
                ...toBehaviorList(seq?.behavior),
            ];
            if (!b.length) b = toBehaviorList(seq?.viewingHint);
            if (!b.length) b = toBehaviorList(raw.viewingHint);
            this.viewingMode = b.includes('continuous')
                ? 'continuous'
                : b.includes('individuals') || b.includes('non-paged')
                  ? 'individuals'
                  : b.includes('paged') || b.includes('facing-pages')
                    ? 'paged'
                    : 'individuals';
        }
    }

    setCanvas(
        canvasId: string,
        temporalOffset?: IiifTemporalFragment | null,
        region?: CanvasRegion | null,
    ) {
        const found = findCanvasById(this.canvases, canvasId);
        const id = found ? getCanvasId(found) : canvasId;
        this.canvasId = id;
        this.temporalOffset = temporalOffset
            ? { canvasId: id, ...temporalOffset }
            : null;
        this.navigationRegion = region ? { canvasId: id, ...region } : null;
        this.tileSourceError = null;
        if (this.showAnnotations) this.#resetAnnoVis();
        this.dispatchStateChange('canvaschange');
    }
    selectChoice(
        canvasId: string,
        choiceId: string,
        options?: { fallback?: boolean },
    ) {
        (options?.fallback ? this.#fallbackChoices : this.selectedChoices).set(
            canvasId,
            choiceId,
        );
        this.dispatchStateChange('choicechange');
    }
    resetChoices() {
        if (!this.selectedChoices.size) return;
        this.selectedChoices.clear();
        this.dispatchStateChange('choicechange');
    }
    getSelectedChoice(canvasId: string): string | undefined {
        return (
            this.selectedChoices.get(canvasId) ??
            this.#fallbackChoices.get(canvasId)
        );
    }

    updateConfig(c: ViewerConfig) {
        const old = this.config;
        this.config = c;
        if (c.toolbarOpen !== undefined) this.toolbarOpen = c.toolbarOpen;
        if (c.openMenu !== undefined) this.openMenu = c.openMenu;
        if (c.viewingMode) {
            this.viewingMode = c.viewingMode;
            this.#vmUser = true;
        }
        if (c.viewingDirection) this.viewingDirection = c.viewingDirection;
        if (c.locale !== old.locale) this._localeOverride = null;
        if (c.pagedViewOffset !== undefined) {
            this.pagedOffset = c.pagedViewOffset ? 1 : 0;
        }
        for (const [sec, field] of MIRRORED_PANEL_OPEN) {
            const open = c[sec]?.open;
            if (open !== undefined) this[field] = open;
        }
        const g = c.gallery;
        if (g?.dockPosition !== undefined) this.dockSide = g.dockPosition;
        if (g?.expanded !== undefined) {
            this.galleryExpanded = g.expanded;
            if (g.expanded) this.showThumbnailGallery = true;
        }
        const q = c.search?.query;
        if (
            q !== undefined &&
            q !== old.search?.query &&
            q !== this.searchQuery
        ) {
            this.pendingSearchQuery = q;
        }
        const annoOpen = c.annotations?.open;
        if (annoOpen !== undefined && annoOpen !== this.showAnnotations) {
            this.#setAnnoOpen(annoOpen);
        }
        for (const id of this.pluginUiState.keys()) this.#applyPluginCfg(id);
    }

    #flip(
        k:
            | 'toolbarOpen'
            | 'showMetadataPanel'
            | 'showStructuresPanel'
            | 'showCollectionPanel'
            | 'showSearchPanel',
    ) {
        this[k] = !this[k];
        this.dispatchStateChange();
    }
    toggleAnnotations() {
        this.#setAnnoOpen(!this.showAnnotations);
        this.dispatchStateChange();
    }
    toggleToolbar() {
        this.#flip('toolbarOpen');
    }
    toggleMetadataPanel() {
        this.#flip('showMetadataPanel');
    }
    toggleStructuresPanel() {
        this.#flip('showStructuresPanel');
    }
    toggleCollectionPanel() {
        this.#flip('showCollectionPanel');
    }
    toggleSearchPanel() {
        this.#flip('showSearchPanel');
    }
    setOpenMenu(menu: BarMenu | null) {
        if (this.openMenu === menu) return;
        this.openMenu = menu;
        this.dispatchStateChange();
    }
    toggleMenu(menu: BarMenu) {
        this.setOpenMenu(this.openMenu === menu ? null : menu);
    }
    toggleThumbnailGallery() {
        this.showThumbnailGallery = !this.showThumbnailGallery;
        if (!this.showThumbnailGallery) this.galleryExpanded = false;
        this.dispatchStateChange();
    }
    setViewerElement(el: HTMLElement) {
        this.#el = el;
    }
    getStyleRoot(): Document | ShadowRoot | null {
        const r = this.#el?.getRootNode();
        return r && (r.nodeType === 9 || r.nodeType === 11)
            ? (r as Document | ShadowRoot)
            : null;
    }
    toggleFullScreen() {
        if (document.fullscreenElement) return void document.exitFullscreen();
        if (!this.#el) {
            return this.#refuse(
                'viewport',
                'fullscreen-element-missing',
                'toggleFullScreen: no viewer element.',
            );
        }
        this.#el
            .requestFullscreen()
            .catch((e) =>
                this.#refuse(
                    'viewport',
                    'fullscreen-failed',
                    'Fullscreen request failed.',
                    { error: e },
                ),
            );
    }
    toggleCanvasInfo() {
        this.showCanvasInfo = !this.showCanvasInfo;
    }
    setSequenceIndex(index: number) {
        this.selectedSequenceIndex = Math.max(
            0,
            Math.min(index, Math.max(0, this.sequenceCount - 1)),
        );
        this.canvasId = getResourceId(this.canvases[0]);
        this.startCanvasId = null;
        this.temporalOffset = null;
        this.dispatchStateChange();
    }
    setInitialCanvasRegion(r: CanvasRegion | null) {
        this.initialCanvasRegion = r;
    }
    takeNavigationRegion(cid: string): CanvasRegion | null {
        const r = this.navigationRegion;
        if (!r || !sameCanvasId(r.canvasId, cid)) return null;
        this.navigationRegion = null;
        return r;
    }
    get hasCollection(): boolean {
        return this.collectionId !== null && this.collectionItems.length > 0;
    }
    #structures = computed(() =>
        this.manifestId ? manifestsState.getStructures(this.manifestId) : [],
    );
    get structures(): StructureNode[] {
        return this.#structures.get();
    }
    #seqStructs = computed(() =>
        this.#structures.get().filter((n) => n.behaviors.includes('sequence')),
    );
    get sequenceStructures(): StructureNode[] {
        return this.#seqStructs.get();
    }
    #nonSeqStructs = computed(() =>
        tableOfContentsRanges(
            this.#structures
                .get()
                .filter((n) => !n.behaviors.includes('sequence')),
        ),
    );
    get nonSequenceStructures(): StructureNode[] {
        return this.#nonSeqStructs.get();
    }
    #availableLocales = computed(() => {
        const j = this.manifestEntry?.json;
        return j ? collectManifestLocales(j) : [];
    });
    get availableLocales(): string[] {
        return this.#availableLocales.get();
    }
    setLocale(locale: string | null) {
        this._localeOverride = locale;
    }
    setViewingMode(mode: 'individuals' | 'paged' | 'continuous') {
        this.viewingMode = mode;
        if (mode === 'paged') this.#gotoGroup(this.#pagedGroupIdx());
        this.dispatchStateChange();
    }
    togglePagedOffset() {
        this.pagedOffset = this.pagedOffset ? 0 : 1;
        this.config.pagedViewOffset = this.pagedOffset === 1;
        this.#gotoGroup(this.#pagedGroupIdx());
        this.dispatchStateChange();
    }

    async search(query: string) {
        this.dispatchStateChange();
        if (query.trim()) {
            this.isSearching = true;
            this.searchQuery = query;
            this.searchResults = [];
            let forceSettled = false;
            try {
                const json = this.manifestEntry?.json;
                if (!json) {
                    logger.debug('search deferred, no manifest:', query);
                    this.pendingSearchQuery = query;
                } else {
                    let results: SearchResultGroup[];
                    if (this.searchProvider && this.manifestId) {
                        results = await this.searchProvider(query, {
                            manifestId: this.manifestId,
                            manifestJson: json,
                            canvases: this.canvases,
                            canvasId: this.canvasId,
                        });
                    } else {
                        const svc = discoverSearchService(json);
                        if (!svc) {
                            forceSettled = true;
                            this.#refuse(
                                'search',
                                'search-service-missing',
                                'No IIIF search service found in manifest.',
                                { detail: { query } },
                            );
                            return;
                        }
                        const res = await fetch(
                            `${svc.serviceId}?q=${encodeURIComponent(query)}`,
                        );
                        if (!res.ok) throw new Error(SEARCH_FAILED);
                        results = parseSearchResponse(
                            await res.json(),
                            svc.version,
                            this.canvases,
                        );
                    }
                    this.searchResults = results;
                    this.searchAnnotations = buildSearchAnnotations(
                        results,
                        this.canvases,
                    );
                }
            } catch (e) {
                forceSettled = true;
                logger.error('search failed', e);
                this.#errRep?.({
                    severity: 'error',
                    scope: 'search',
                    code: 'search-failed',
                    message: SEARCH_FAILED,
                    error: e,
                    detail: { query },
                });
            } finally {
                if (forceSettled || !this.pendingSearchQuery) {
                    this.isSearching = false;
                }
            }
        }
        this.dispatchStateChange();
    }

    setHoveredAnnotationId(id: string | null): void {
        this.hoveredAnnotationId = id;
    }
    setActiveAnnotationId(id: string | null): void {
        this.activeAnnotationId =
            id !== null && id === this.activeAnnotationId ? null : id;
    }
    setAnnotationVisible(id: string, visible: boolean): void {
        this.annotationVisibilityTouched = true;
        if (visible) this.visibleAnnotationIds.add(id);
        else this.visibleAnnotationIds.delete(id);
    }
    setAllAnnotationsVisible(visible: boolean): void {
        if (visible) this.showVisibleCanvasAnnotations();
        else this.visibleAnnotationIds = new TrackedSet();
        this.annotationVisibilityTouched = true;
    }
    setGalleryExpanded(expanded: boolean): void {
        this.galleryExpanded = expanded;
        if (expanded) this.showThumbnailGallery = true;
        this.dispatchStateChange();
    }
    toggleGalleryExpanded(): void {
        this.setGalleryExpanded(!this.galleryExpanded);
    }
    setDockSide(side: string): void {
        this.dockSide = side;
    }

    #patchPlugin(
        id: string,
        fn: (cur: PluginUiEntry) => Partial<PluginUiEntry>,
        emit = false,
    ): boolean {
        const cur = this.pluginUiState.get(id);
        if (!cur) return false;
        const next = fn(cur);
        if (
            !Object.entries(next).some(
                ([k, v]) => cur[k as keyof PluginUiEntry] !== v,
            )
        ) {
            return false;
        }
        this.pluginUiState.set(id, { ...cur, ...next });
        if (emit) this.dispatchStateChange();
        return true;
    }
    #pluginCfg = (id: string): PluginUiConfig | undefined =>
        this.config.plugins?.[id];
    ensurePluginUiState(
        id: string,
        target: PluginUiTarget = 'panel',
        position: 'left' | 'right' | 'bottom' | 'overlay' = 'left',
    ): void {
        if (!this.pluginUiState.has(id)) {
            this.pluginUiState.set(id, {
                open: false,
                visible: true,
                available: true,
                target,
                position,
            });
        }
        this.#applyPluginCfg(id);
    }
    #applyPluginCfg(id: string): void {
        const c = this.#pluginCfg(id);
        if (!c) return;
        this.#patchPlugin(id, (cur) => ({
            open: c.open ?? cur.open,
            visible: c.visible ?? cur.visible,
            target: c.target ?? cur.target,
            position: c.position ?? cur.position,
        }));
    }
    getPluginTarget(id: string): PluginUiTarget {
        return this.pluginUiState.get(id)?.target ?? 'panel';
    }
    setPluginTarget(id: string, target: PluginUiTarget): void {
        this.#patchPlugin(id, () => ({ target }), true);
    }
    getPluginPosition(id: string): 'left' | 'right' | 'bottom' | 'overlay' {
        return this.pluginUiState.get(id)?.position ?? 'left';
    }
    setPluginPosition(
        id: string,
        position: 'left' | 'right' | 'bottom' | 'overlay',
    ): void {
        this.#patchPlugin(id, () => ({ position }), true);
    }
    setPluginAvailable(id: string, available: boolean): void {
        this.#patchPlugin(
            id,
            (cur) =>
                cur.available === available
                    ? {}
                    : {
                          available,
                          open: available
                              ? cur.open || (this.#pluginCfg(id)?.open ?? false)
                              : false,
                      },
            true,
        );
    }
    isPluginOpen(id: string): boolean {
        return this.pluginUiState.get(id)?.open ?? false;
    }
    setPluginOpen(id: string, open: boolean): void {
        this.#patchPlugin(id, () => ({ open }), true);
    }
    togglePluginOpen(id: string): void {
        this.#patchPlugin(id, (cur) => ({ open: !cur.open }), true);
    }
    closePluginFlyouts(): void {
        let changed = false;
        for (const f of this.pluginFlyouts) {
            if (
                this.getPluginTarget(f.pluginId) === 'flyout' &&
                f.dismiss !== 'explicit'
            ) {
                changed =
                    this.#patchPlugin(f.pluginId, () => ({ open: false })) ||
                    changed;
            }
        }
        if (changed) this.dispatchStateChange();
    }
    registerSdkChrome(c: {
        id: string;
        name: string;
        label?: () => string;
        icon: IconDescriptor;
        target: PluginUiTarget;
        dismiss: 'light' | 'explicit';
        mount: PluginMountThunk;
        fills?: boolean;
        position?: 'left' | 'right' | 'bottom' | 'overlay';
    }): void {
        const { id, name, label, icon, target, dismiss, mount, fills } = c;
        this.ensurePluginUiState(id, target, c.position ?? 'left');
        const domId = `tri-flyout-${id}`;
        this.pluginMenuButtons = [
            ...this.pluginMenuButtons,
            {
                id: `${id}:toggle`,
                pluginId: id,
                iconDescriptor: icon,
                tooltip: name,
                label,
                flyoutDomId: domId,
                onClick: () => this.togglePluginOpen(id),
                isActive: () => this.isPluginOpen(id),
                isVisible: () => {
                    const u = this.pluginUiState.get(id);
                    return (u?.visible ?? true) && (u?.available ?? true);
                },
                order: 200,
            },
        ];
        this.pluginPanels = [
            ...this.pluginPanels,
            {
                id: `${id}:panel`,
                pluginId: id,
                name,
                label,
                iconDescriptor: icon,
                mount,
                fills,
                isVisible: () =>
                    this.getPluginTarget(id) === 'panel' &&
                    this.isPluginOpen(id),
            },
        ];
        this.pluginFlyouts = [
            ...this.pluginFlyouts,
            {
                id: `${id}:flyout`,
                domId,
                pluginId: id,
                name,
                label,
                iconDescriptor: icon,
                mount,
                dismiss,
            },
        ];
    }
    unregisterPlugin(id: string): void {
        const keep = (e: { id: string }) => !e.id.startsWith(`${id}:`);
        this.pluginMenuButtons = this.pluginMenuButtons.filter(keep);
        this.pluginPanels = this.pluginPanels.filter(keep);
        this.pluginFlyouts = this.pluginFlyouts.filter(keep);
        this.#ovlReg.disposeOwnedBy(id);
        this.#trReg.disposeOwnedBy(id);
        for (const [cid, owner] of [...this.#claimed]) {
            if (owner === id) {
                this.#claimed.delete(cid);
                this.companionPhases.delete(cid);
            }
        }
        this.publishedPluginStates.delete(id);
        this.pluginUiState.delete(id);
    }
    destroyAllPlugins(): void {
        this.pluginMenuButtons = [];
        this.pluginPanels = [];
        this.pluginFlyouts = [];
        this.#ovlReg.disposeAll();
        this.#trReg.disposeAll();
        this.#claimed.clear();
        this.companionPhases.clear();
        this.publishedPluginStates.clear();
        this.pluginUiState.clear();
    }
    publishPluginState(id: string, published: unknown): () => void {
        if (
            this.publishedPluginStates.has(id) &&
            this.publishedPluginStates.get(id) !== published
        ) {
            this.#refuse(
                'plugin',
                'plugin-state-refused',
                `publishPluginState "${id}": already published; retire the first.`,
            );
            return () => {};
        }
        this.publishedPluginStates.set(id, published);
        return once(() => {
            if (this.publishedPluginStates.get(id) === published) {
                this.publishedPluginStates.delete(id);
            }
        });
    }
    getPluginState(id: string): unknown {
        return this.publishedPluginStates.get(id) ?? null;
    }

    subscribe(
        listener: () => void,
        onError?: (error: unknown) => void,
    ): () => void {
        const entry = { listener, onError };
        this.#subL.push(entry);
        if (!this.#stopSub && typeof window !== 'undefined') {
            const self = this as unknown as Record<string, unknown>;
            const snap = () =>
                NOTIFYING_MEMBERS.flatMap((m) => {
                    const v = self[m];
                    if (v instanceof TrackedMap)
                        return [v, v.size, ...[...v].flat()];
                    if (v instanceof TrackedSet) return [v, v.size, ...v];
                    return [v];
                });
            let start: unknown[] | null = untrack(snap);
            this.#stopSub = effectRoot(() => {
                effect(() => {
                    for (const m of NOTIFYING_MEMBERS) {
                        const v = self[m];
                        if (v instanceof TrackedSet || v instanceof TrackedMap)
                            v.keys();
                    }
                    const first = start;
                    start = null;
                    untrack(() => {
                        if (first) {
                            const now = snap();
                            if (
                                first.length === now.length &&
                                first.every((v, i) => Object.is(v, now[i]))
                            ) {
                                return;
                            }
                        }
                        for (const e of [...this.#subL]) {
                            try {
                                e.listener();
                            } catch (err) {
                                if (e.onError) {
                                    try {
                                        e.onError(err);
                                    } catch (re) {
                                        // triiiceratops-console-allow: subscription isolation last-resort fallback.
                                        console.error(
                                            '[ViewerState] A subscription error reporter threw; delivery continues.',
                                            re,
                                        );
                                    }
                                } else {
                                    // triiiceratops-console-allow: subscription isolation last-resort fallback.
                                    console.error(
                                        '[ViewerState] A subscription listener threw; other listeners are unaffected.',
                                        err,
                                    );
                                }
                            }
                        }
                    });
                });
            });
        }
        return () => {
            const i = this.#subL.indexOf(entry);
            if (i !== -1) this.#subL.splice(i, 1);
        };
    }
    destroy(): void {
        this.#stopSub?.();
        this.#stopSub = null;
        this.#subL = [];
        this.destroyAllPlugins();
    }
}

defineSignalProps(ViewerState.prototype, {
    manifestId: null,
    canvasId: null,
    showAnnotations: false,
    showThumbnailGallery: false,
    toolbarOpen: false,
    openMenu: null,
    isFullScreen: false,
    showMetadataPanel: false,
    showCanvasInfo: false,
    showStructuresPanel: false,
    initialCanvasRegion: null,
    temporalOffset: null,
    navigationRegion: null,
    dockSide: 'bottom',
    visibleAnnotationIds: () => new TrackedSet<string>(),
    annotationVisibilityTouched: false,
    hoveredAnnotationId: null,
    activeAnnotationId: null,
    tileSourceError: null,
    selectedSequenceIndex: 0,
    collectionId: null,
    collectionLabel: '',
    collectionThumbnail: '',
    collectionItems: () => [],
    showCollectionPanel: false,
    _viewingDirection: 'left-to-right',
    searchProvider: null,
    imageFetch: null,
    manifestRequestConfig: undefined,
    activeLocale: () => language.current,
    _localeOverride: null,
    _viewingMode: 'individuals',
    pagedOffset: 1,
    galleryExpanded: false,
    visibleCanvasIds: () => [],
    rendererReady: false,
    imageAdjustments: NEUTRAL_IMAGE_ADJUSTMENTS,
    viewportRotation: 0,
    viewportInset: ZERO_VIEWPORT_INSET,
    chromeInset: ZERO_VIEWPORT_INSET,
    paintLayerRevision: 0,
    overlayLayerRevision: 0,
    transportChromeRevision: 0,
    startCanvasId: null,
    searchQuery: '',
    pendingSearchQuery: null,
    searchResults: () => [],
    isSearching: false,
    showSearchPanel: false,
    searchAnnotations: () => [],
    pluginMenuButtons: () => [],
    pluginPanels: () => [],
    pluginFlyouts: () => [],
    annotationEditBus: () => {
        const activeId = signal<string | null>(null);
        return {
            requestEdit: (_id: string) => {},
            get activeEditAnnotationId() {
                return activeId.get();
            },
            set activeEditAnnotationId(v: string | null) {
                activeId.set(v);
            },
        };
    },
});

export const VIEWER_STATE_KEY = 'triiiceratops:viewerState';
