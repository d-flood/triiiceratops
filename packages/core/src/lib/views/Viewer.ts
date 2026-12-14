import { installTrustedTypesPolicy } from '../utils/trustedTypes.js';

installTrustedTypesPolicy();

import {
    cx,
    h,
    icon,
    keyed,
    list,
    pluginMountHost,
    show,
    svg,
    uiSpinner,
} from '../dom.js';
import {
    afterFlush,
    captureContext,
    computed,
    effect,
    effectRoot,
    onCleanup,
    onPause,
    pausable,
    runWithContext,
    setCtx,
    signal,
    syncEffect,
    untrack,
    withContext,
    type Pausable,
} from '../reactive.js';
import {
    createHostCatalogs,
    getMessages,
    language,
    type MessageKey,
    provideActiveLocale,
    resolveChromeName,
} from '../state/i18n.js';
import {
    provideBooted,
    provideReducedMotion,
    useBooted,
    watchReducedMotion,
} from '../state/reducedMotion.js';
import { FOCUS_MEMORY_KEY, createFocusMemory } from '../utils/focusMemory.js';
import { VIEWER_STATE_KEY, ViewerState } from '../state/viewer.js';
import { startManifestRequest } from '../state/earlyManifestRequest.js';
import {
    applyTheme,
    suppressTransitionsForOneFrame,
} from '../theme/themeManager.js';
import type { BuiltInTheme, ThemeConfig } from '../theme/types.js';
import {
    CONTROLS_MODES,
    DEFAULT_CONTROLS,
    DEFAULT_NAV_ALIGN,
    DEFAULT_NAV_EDGE,
    DEFAULT_NAV_STYLE,
    DEFAULT_TOOLBAR_ANCHOR,
    NAV_ALIGNS,
    NAV_EDGES,
    NAV_STYLES,
    TOOLBAR_ANCHORS,
    type ControlsMode,
    type NavAlign,
    type NavEdge,
    type NavStyle,
    type SearchProvider,
    type ToolbarSide,
    type ViewerConfig,
} from '../types/config.js';
import {
    PLUGIN_ERROR_EVENT,
    isSdkPlugin,
    type PluginError,
    type PluginErrorPhase,
    type PluginErrorReport,
    type PluginLocaleService,
    type SdkPlugin,
} from '../types/plugin.js';
import { VIEWER_ERROR_EVENT, type ViewerError } from '../types/viewerError.js';
import { configureLogging, logger } from '../logging/logger.js';
import {
    CORE_VERSION,
    capabilities as coreCapabilities,
    pluginApiVersion,
} from '../plugin/api.js';
import { createPluginStyleService } from '../plugin/styleService.js';
import { createPluginLocaleService } from '../plugin/localeService.js';
import { createPluginUiService } from '../plugin/uiService.js';
import { createPluginSurface } from '../plugin/surface.js';
import {
    applyChoices,
    parseContentState,
    type CanvasRegion,
    type ContentStateTarget,
} from '../utils/contentState.js';
import {
    readContentStateFromLocation,
    resolveContentState,
} from '../utils/contentStateIngestion.js';
import { startContentStateWriter } from '../utils/contentStateWriter.js';
import { sdkPluginChromeId } from '../utils/pluginId.js';
import { getThumbnailSrc } from '../utils/getThumbnailSrc.js';
import { isUnsupportedCanvasFor } from '../utils/paintingBodies.js';
import {
    canvasPaintsImage,
    getVisibleViewerCanvases,
} from '../utils/resolveCanvasImage.js';
import {
    findCanvasIndexById,
    getResourceId,
    sameCanvasId,
} from '../utils/iiifIds.js';
import { copyJson, sameJson } from '../utils/sameJson.js';
import { getCanvasId } from '../components/viewerControls.js';
import { AnnotationOverlay } from './AnnotationOverlay.js';
import { AnnotationShapeOverlay } from './AnnotationShapeOverlay.js';
import { CanvasHost } from './CanvasHost.js';
import { AnnotationPanel } from './AnnotationPanel.js';
import { CollectionPanel } from './CollectionPanel.js';
import { MetadataPanel } from './MetadataPanel.js';
import { PanelStack, type PanelStackItem } from './PanelStack.js';
import { SearchPanel } from './SearchPanel.js';
import { StructuresPanel } from './StructuresPanel.js';
import { ThumbnailGallery } from './ThumbnailGallery.js';
import { Toolbar } from './Toolbar.js';
import { ViewerControls } from './ViewerControls.js';
import type { IconName } from '../generated/icons.js';

export interface ViewerProps {
    readonly manifestId?: string;
    readonly manifestJson?: any;
    readonly canvasId?: string;
    readonly contentState?: string;
    readonly readContentStateFromUrl?: boolean;
    readonly writeContentStateToUrl?: boolean;
    readonly contentStateUrlParam?: string;
    readonly acceptDroppedContentState?: boolean;
    readonly plugins?: readonly SdkPlugin[] | null | boolean;
    readonly theme?: BuiltInTheme;
    readonly themeConfig?: ThemeConfig;
    readonly config?: ViewerConfig;
    readonly searchProvider?: SearchProvider | null;
    readonly initialCanvasRegion?: CanvasRegion | null;
    readonly onpluginerror?: (error: PluginError) => void;
    readonly onviewererror?: (error: ViewerError) => void;
}

type TileErr =
    | { type: 'auth' }
    | { type: 'load'; message?: string; details?: string }
    | null;

type Side = 'left' | 'right';

const EASE = 'cubic-bezier(.215,.61,.355,1)';
const pick = <T extends string>(
    v: T | undefined,
    list: readonly T[],
    def: T,
): T => (v && list.includes(v) ? v : def);

function animShow(
    when: () => boolean,
    render: () => HTMLElement,
    animate: (el: HTMLElement, entering: boolean) => Animation | null,
    onRail?: (leaving: boolean) => void,
    onPresent?: (present: boolean) => void,
): Node {
    const anchor = document.createComment('');
    const frag = document.createDocumentFragment();
    frag.appendChild(anchor);
    const ctx = captureContext();
    const booted = useBooted();
    let el: HTMLElement | null = null;
    let dispose: (() => void) | null = null;
    let group: Pausable<HTMLElement> | null = null;
    let mounted = false;
    let present = false;
    let init = true;
    let anim: Animation | null = null;

    const setPresent = (next: boolean) => {
        if (present === next) return;
        present = next;
        onPresent?.(next);
    };

    const kill = () => {
        anim?.cancel();
        anim = null;
        dispose?.();
        dispose = null;
        group = null;
        el?.remove();
        el = null;
        setPresent(false);
    };

    const play = (a: Animation | null, done?: () => void) => {
        if (a) {
            anim = a;
            a.onfinish = () => {
                if (anim !== a) return;
                anim = null;
                done?.();
            };
        }
        return a;
    };

    // An interrupted transition turns back from where it is instead of snapping.
    const turn = (entering: boolean, done?: () => void) => {
        if (!anim) return play(animate(el!, entering), done);
        anim.reverse();
        return play(anim, done);
    };

    const leave = () => {
        kill();
        onRail?.(false);
    };

    // An enclosing block leaving takes this one with it, frozen.
    onPause((paused) => {
        if (!el || !mounted) return;
        el.inert = paused;
        if (paused) group?.pause();
        else group?.resume();
        turn(!paused)?.effect?.updateTiming({
            fill: paused ? 'forwards' : 'none',
        });
    });

    syncEffect(() => {
        const want = when();
        if (want !== mounted) {
            mounted = want;
            if (want) {
                onRail?.(false);
                if (el) {
                    el.inert = false;
                    group?.resume();
                    turn(true);
                } else {
                    let node!: HTMLElement;
                    dispose = effectRoot(() => {
                        group = pausable(() => runWithContext(ctx, render));
                        node = group.value;
                    });
                    el = node;
                    anchor.parentNode?.insertBefore(node, anchor);
                    setPresent(true);
                    if (!init || booted()) play(animate(node, true));
                }
            } else if (el) {
                el.inert = true;
                group?.pause();
                if (turn(false, leave)) onRail?.(true);
                else kill();
            }
        }
        init = false;
    });

    onCleanup(kill);
    return frag;
}

export function Viewer(
    props: ViewerProps,
    onState?: (state: ViewerState) => void,
): HTMLElement {
    return withContext(() => {
        const reduced = signal(false);
        onCleanup(watchReducedMotion((r) => reduced.set(r)));
        provideReducedMotion({
            get current() {
                return reduced.get();
            },
        });
        let booted = false;
        provideBooted(() => booted);
        afterFlush(() => (booted = true));

        const playFrames = (
            node: HTMLElement,
            entering: boolean,
            duration: number,
            frames: () => Keyframe[] | null,
        ): Animation | null => {
            if (reduced.get() || typeof node.animate !== 'function')
                return null;
            const f = frames();
            return (
                f &&
                node.animate(entering ? f : f.reverse(), {
                    duration,
                    easing: EASE,
                })
            );
        };

        const slide =
            (axis: 'width' | 'height', clip = axis === 'width') =>
            (node: HTMLElement, entering: boolean) =>
                playFrames(node, entering, 200, () => {
                    const px = node.getBoundingClientRect()[axis];
                    if (!px) return null;
                    const mk = (v: string): Keyframe => ({
                        [axis]: v,
                        [axis === 'width' ? 'minWidth' : 'minHeight']: '0px',
                        ...(clip ? { overflow: 'hidden' } : {}),
                    });
                    return [mk('0px'), mk(`${px}px`)];
                });

        const expandAnim = (node: HTMLElement, entering: boolean) =>
            playFrames(node, entering, 260, () => {
                const c = `calc(100% - ${vs.galleryExtent}px)`;
                const e = vs.dockSide;
                return [
                    {
                        clipPath: `inset(${e === 'bottom' ? `${c} 0 0 0` : e === 'top' ? `0 0 ${c} 0` : e === 'left' ? `0 ${c} 0 0` : `0 0 0 ${c}`})`,
                    },
                    { clipPath: 'inset(0)' },
                ];
            });

        const cfg = () => props.config ?? {};
        const sdkPlugins = computed(() =>
            Array.isArray(props.plugins)
                ? props.plugins.filter(isSdkPlugin)
                : [],
        );
        const urlParam = () =>
            props.contentStateUrlParam?.trim() || 'iiif-content';

        const rootSig = signal<HTMLElement | undefined>(undefined);
        const rootWidth = signal(0);
        effect(() => {
            const el = rootSig.get();
            if (!el) return;
            const ro = new ResizeObserver(([e]) =>
                rootWidth.set(e.contentRect.width),
            );
            ro.observe(el);
            rootWidth.set(el.getBoundingClientRect().width);
            return () => ro.disconnect();
        });
        const panelsAsBand = () => {
            const w = rootWidth.get();
            return w > 0 && w < 640;
        };

        const focusMem = createFocusMemory();
        setCtx(FOCUS_MEMORY_KEY, focusMem);
        onCleanup(() => focusMem.destroy());

        const vs = new ViewerState(null, undefined);
        onState?.(vs);
        untrack(() => {
            if (props.manifestId && !props.manifestJson) {
                startManifestRequest(
                    vs,
                    props.manifestId,
                    props.config?.requests,
                );
            }
        });
        setCtx(VIEWER_STATE_KEY, vs);

        const dispatchRoot = (type: string, detail: unknown) =>
            untrack(() => rootSig.get())?.dispatchEvent(
                new CustomEvent(type, {
                    detail,
                    bubbles: true,
                    composed: true,
                }),
            );

        function emitViewerError(err: ViewerError): void {
            if (err.severity === 'error') {
                logger.error(
                    `[${err.code}] ${err.message}`,
                    err.error ?? err.detail ?? '',
                );
            } else {
                logger.warn(`[${err.code}] ${err.message}`, err.detail ?? '');
            }
            dispatchRoot(VIEWER_ERROR_EVENT, err);
            untrack(() => props.onviewererror)?.(err);
        }
        vs.setErrorReporter(emitViewerError);

        let themedEl: HTMLElement | undefined;
        effect(() => {
            const el = rootSig.get();
            if (!el) return;
            // Only the theme props are tracked here, so a re-run on the same root is a theme change.
            if (el === themedEl) suppressTransitionsForOneFrame(el);
            themedEl = el;
            applyTheme(el, props.theme, props.themeConfig);
            vs.setViewerElement(el);
            focusMem.attach(el);
        });

        const viewerLocale = () =>
            vs._localeOverride ?? cfg().locale ?? language.current;
        const hostCatalogs = createHostCatalogs(cfg);
        provideActiveLocale({
            get current() {
                return viewerLocale();
            },
            host: hostCatalogs,
        });
        const m = getMessages();
        effect(() => hostCatalogs.request(viewerLocale()));

        // ── Content-state ingestion ──
        let urlChecked = false;
        let ingested: string | undefined;
        const urlCS = untrack(() =>
            props.readContentStateFromUrl || props.writeContentStateToUrl
                ? readContentStateFromLocation(urlParam())
                : undefined,
        );
        let urlView: ContentStateTarget | null = untrack(() => {
            if (!props.writeContentStateToUrl || !urlCS) return null;
            const v = parseContentState(urlCS);
            const host = props.manifestId || getResourceId(props.manifestJson);
            return v && (!host || sameCanvasId(v.manifestId, host)) ? v : null;
        });
        let restoredMid = '';
        let urlOpeningMid = '';
        let firstCid: string | undefined;

        const hasCanvas = (cid: string) =>
            findCanvasIndexById(vs.canvases, cid) >= 0;

        function urlViewOutranksHost(): boolean {
            if (
                restoredMid &&
                !sameCanvasId(restoredMid, untrack(() => vs.manifestId) ?? '')
            ) {
                restoredMid = '';
            }
            if (urlView) return true;
            if (!restoredMid) return false;
            // Read only here so the region effect does not re-run on every manifest change.
            const mid = props.manifestId;
            return !mid || sameCanvasId(restoredMid, mid);
        }

        function hostCid(): string | undefined {
            const cid = props.canvasId;
            if (!cid) return undefined;
            firstCid ??= cid;
            if (cid !== firstCid) {
                urlView = null;
                restoredMid = '';
            }
            return urlViewOutranksHost() ? undefined : cid;
        }

        function startCid(mid: string): string | undefined {
            if (urlView && !sameCanvasId(urlView.manifestId, mid))
                dropUrlView();
            const host = hostCid();
            return urlView ? urlView.canvasId : host;
        }

        function applyCid(id: string) {
            untrack(() => {
                if (vs.manifestId && vs.canvases.length && !hasCanvas(id))
                    return;
                if (id !== vs.canvasId) vs.setCanvas(id);
            });
        }

        function dropUrlView() {
            if (!urlView) return;
            urlView = null;
            untrack(() =>
                vs.setInitialCanvasRegion(props.initialCanvasRegion ?? null),
            );
            const cid = untrack(() => props.canvasId);
            if (cid) applyCid(cid);
        }

        function restoreUrlView(): boolean {
            const v = urlView;
            if (
                v?.canvasId &&
                sameCanvasId(v.manifestId, vs.manifestId ?? '') &&
                hasCanvas(v.canvasId)
            ) {
                urlView = null;
                restoredMid = v.manifestId;
                applyChoices(vs, v.choices);
                vs.setCanvas(v.canvasId, v.time, v.region);
                return true;
            }
            dropUrlView();
            return false;
        }

        effect(() => {
            vs.activeLocale = viewerLocale();
        });
        effect(() => {
            vs.setManifestRequestConfig(props.config?.requests);
        });
        effect(() => {
            vs.setSearchProvider(props.searchProvider ?? null);
        });
        effect(() => {
            const r = props.initialCanvasRegion ?? null;
            if (!urlViewOutranksHost()) vs.setInitialCanvasRegion(r);
        });

        let lastMid = '';
        let lastCid = '';
        const afterLoad = () => {
            lastCid = '';
            restoreUrlView();
        };

        effect(() => {
            const mid = props.manifestId;
            const mjson = props.manifestJson;
            if (mid && mjson) {
                const reqCid = untrack(() => startCid(mid));
                lastMid = mid;
                void vs
                    .setManifestData(mid, mjson, { canvasId: reqCid })
                    .then(afterLoad);
                return;
            }
            if (mid && mid !== lastMid) {
                lastMid = mid;
                if (
                    sameCanvasId(mid, untrack(() => vs.manifestId) ?? '') ||
                    sameCanvasId(mid, urlOpeningMid) ||
                    (untrack(() => vs.collectionId) &&
                        mid === untrack(() => vs.collectionId))
                )
                    return;
                const reqCid = untrack(() => startCid(mid));
                void vs
                    .setManifest(mid, {
                        requestConfig: props.config?.requests,
                        canvasId: reqCid,
                    })
                    .then(afterLoad);
            }
        });

        effect(() => {
            const cid = props.canvasId;
            if (cid && cid !== lastCid) {
                lastCid = cid;
                const id = untrack(hostCid);
                if (id) applyCid(id);
            }
        });

        effect(() => {
            const byProps = !!(props.manifestId || props.manifestJson);
            const explicit = props.contentState?.trim();
            const fromUrl = untrack(() => {
                if (urlChecked) return undefined;
                urlChecked = true;
                return byProps || explicit ? undefined : urlCS;
            });
            if (byProps) return;
            const val = explicit || fromUrl;
            if (!val || val === ingested) return;
            ingested = val;
            untrack(() => void ingestCS(val));
        });

        async function ingestCS(val: string, dropped = false): Promise<void> {
            const res = await resolveContentState(val, {
                requestConfig: untrack(() => props.config?.requests),
                report: emitViewerError,
            });
            if (
                !res ||
                val !== ingested ||
                (!dropped &&
                    untrack(() => !!(props.manifestId || props.manifestJson)))
            ) {
                return;
            }
            const { target: t, manifestJson: deref } = res;
            const claim = !dropped && !!urlView && val === urlCS;
            let view: ContentStateTarget | null = null;
            if (!dropped && urlView) {
                if (!claim && sameCanvasId(urlView.manifestId, t.manifestId))
                    view = urlView;
                else dropUrlView();
            }
            const initR = untrack(() => props.initialCanvasRegion);
            if (!view && t.region && !initR)
                vs.setInitialCanvasRegion(t.region);
            const tCid = untrack(() => props.canvasId) ? undefined : t.canvasId;
            const reqCid = view ? view.canvasId : tCid;
            if (view || claim) urlOpeningMid = t.manifestId;
            if (deref)
                await vs.setManifestData(t.manifestId, deref, {
                    canvasId: reqCid,
                });
            else
                await vs.setManifest(t.manifestId, {
                    requestConfig: untrack(() => props.config?.requests),
                    canvasId: reqCid,
                });
            if (view || claim) urlOpeningMid = '';
            if (view) {
                const nav = !urlView;
                if (restoreUrlView()) return;
                const curCid = untrack(() => props.canvasId);
                if (nav && curCid) applyCid(curCid);
                if (t.region && !untrack(() => props.initialCanvasRegion))
                    vs.setInitialCanvasRegion(t.region);
            }
            applyChoices(vs, t.choices);
            if (!tCid || !hasCanvas(tCid)) return;
            if (claim) restoredMid = t.manifestId;
            if (view || t.time) vs.setCanvas(tCid, t.time);
        }

        let lastCfg: ViewerConfig | undefined;
        effect(() => {
            const c = cfg();
            configureLogging({ debug: c.debug ?? false });
            if (!sameJson(lastCfg, c)) {
                lastCfg = copyJson(c);
                vs.updateConfig(c);
            }
        });

        let writeErrReported = false;
        effect(() => {
            if (!props.writeContentStateToUrl) return;
            return startContentStateWriter(vs, {
                param: urlParam(),
                report(err) {
                    if (writeErrReported) return;
                    writeErrReported = true;
                    emitViewerError(err);
                },
            });
        });

        // ── SDK plugins ──
        type Rec = {
            plugin: SdkPlugin;
            el: HTMLElement;
            chromeId: string;
            deactivate: () => void;
            reported: boolean;
            failed: boolean;
        };
        let recs: Rec[] = [];

        const localeSrc = {
            get current() {
                return vs.activeLocale;
            },
            subscribe(cb: (l: string) => void) {
                let prev = vs.activeLocale;
                return vs.subscribe(() => {
                    const next = vs.activeLocale;
                    if (next !== prev) cb((prev = next));
                });
            },
        };

        function emitPluginErr(
            rec: Rec,
            phase: PluginErrorPhase,
            error: unknown,
        ) {
            if (phase !== 'cleanup') {
                if (rec.reported) return;
                rec.reported = true;
            }
            const payload: PluginError = {
                pluginName: rec.plugin.name,
                pluginVersion: rec.plugin.version,
                phase,
                error,
                retry: () => {
                    const i = recs.findIndex((r) => r.plugin === rec.plugin);
                    if (i !== -1) deactivateRec(recs.splice(i, 1)[0]);
                    activatePlugin(rec.plugin);
                },
            };
            logger.error(`plugin ${rec.plugin.name} ${phase} failed`, error);
            dispatchRoot(PLUGIN_ERROR_EVENT, payload);
            untrack(() => props.onpluginerror)?.(payload);
        }

        function activatePlugin(plugin: SdkPlugin) {
            const chromeId = sdkPluginChromeId(plugin);
            const locale: PluginLocaleService = createPluginLocaleService(
                localeSrc,
                plugin.catalog,
            );
            const el = h('div', {
                class: 'tri-sdk-plugin',
                'data-plugin-name': plugin.name,
                'data-plugin-target': plugin.target,
            });
            const rec: Rec = {
                plugin,
                el,
                chromeId,
                deactivate: () => {},
                reported: false,
                failed: false,
            };
            const root = vs.getStyleRoot() ?? document;
            // Svelte discovers the style root in its first post-mount effect.
            const staging = h('div', { hidden: true }, el);
            if ('host' in root) root.append(staging);
            recs.push(rec);
            const reportError = (r: PluginErrorReport) => {
                if (r.phase === 'setup' || r.phase === 'mount')
                    rec.failed = true;
                emitPluginErr(rec, r.phase, r.error);
            };
            try {
                rec.deactivate = plugin.activate({
                    container: el,
                    viewerState: vs,
                    coreVersion: CORE_VERSION,
                    pluginApiVersion,
                    capabilities: coreCapabilities,
                    styles: createPluginStyleService(root, plugin.name),
                    locale,
                    ui: createPluginUiService(),
                    surface: createPluginSurface(vs, chromeId, plugin.target),
                    reportError,
                }).deactivate;
            } catch (e) {
                rec.failed = true;
                emitPluginErr(rec, 'setup', e);
            }
            queueMicrotask(() => staging.remove());
            if (rec.failed) {
                try {
                    rec.deactivate();
                } catch (e) {
                    logger.error('plugin teardown threw', e);
                }
                vs.unregisterPlugin(chromeId);
                el.remove();
                return;
            }
            const title = plugin.title;
            vs.registerSdkChrome({
                id: chromeId,
                name: plugin.name,
                label: title ? () => locale.t(title) : undefined,
                icon: plugin.icon,
                target: plugin.target,
                dismiss: plugin.dismiss ?? 'light',
                mount: (node) => {
                    node.appendChild(el);
                    return () => {
                        if (el.parentNode === node) node.removeChild(el);
                    };
                },
                fills: plugin.fills,
            });
        }

        function deactivateRec(r: Rec) {
            vs.unregisterPlugin(r.chromeId);
            try {
                r.deactivate();
            } catch (e) {
                logger.error('plugin deactivate threw', e);
            }
            r.el.remove();
        }

        effect(() => {
            const want = new Set(sdkPlugins.get());
            untrack(() => {
                recs = recs.filter((r) => {
                    const keep = want.has(r.plugin);
                    if (!keep) deactivateRec(r);
                    return keep;
                });
                for (const p of want)
                    if (!recs.some((r) => r.plugin === p)) activatePlugin(p);
            });
        });

        onCleanup(() => {
            for (const r of recs) deactivateRec(r);
            recs = [];
            vs.destroy();
        });

        effect(() => {
            if (typeof window === 'undefined') return;
            const fn = () => {
                vs.isFullScreen = !!document.fullscreenElement;
            };
            document.addEventListener('fullscreenchange', fn);
            return () => document.removeEventListener('fullscreenchange', fn);
        });

        // ── Layout & panels ──
        const controls = (): ControlsMode =>
            pick(vs.config.controls, CONTROLS_MODES, DEFAULT_CONTROLS);
        const navStyle = (): NavStyle =>
            pick(vs.config.nav?.style, NAV_STYLES, DEFAULT_NAV_STYLE);
        const navAlign = (): NavAlign =>
            pick(vs.config.nav?.align, NAV_ALIGNS, DEFAULT_NAV_ALIGN);
        const tbAnchor = (): 'top' | 'center' =>
            pick(
                vs.config.toolbar?.anchor,
                TOOLBAR_ANCHORS,
                DEFAULT_TOOLBAR_ANCHOR,
            );
        const reqNavEdge = (): NavEdge =>
            pick(vs.config.nav?.edge, NAV_EDGES, DEFAULT_NAV_EDGE);
        const navConflictC = computed(
            () =>
                reqNavEdge() === 'top' &&
                controls() === 'split' &&
                tbAnchor() === 'top',
        );
        const navConflict = () => navConflictC.get();
        const navEdge = (): NavEdge =>
            navConflict() ? 'bottom' : reqNavEdge();

        effect(() => {
            if (navConflict()) {
                emitViewerError({
                    severity: 'warning',
                    scope: 'config',
                    code: 'nav-edge-conflict',
                    message:
                        'nav.edge "top" ignored: a top-anchored toolbar (toolbar.anchor "top") already owns the top edge; nav falls back to "bottom".',
                    detail: {
                        requestedNavEdge: 'top',
                        resolvedNavEdge: 'bottom',
                    },
                });
            }
        });

        const tbSide = (): ToolbarSide | null => {
            if (tbAnchor() === 'top') return null;
            const s = vs.config.toolbar?.side ?? 'left';
            return s === 'left' || s === 'right' ? s : null;
        };

        const CORE_PANELS: readonly {
            id: string;
            cfgKey:
                | 'search'
                | 'annotations'
                | 'information'
                | 'structures'
                | 'collection';
            stateKey:
                | 'SearchPanel'
                | 'Annotations'
                | 'MetadataPanel'
                | 'StructuresPanel'
                | 'CollectionPanel';
            title: MessageKey;
            iconName: IconName;
            render: () => Node;
        }[] = [
            {
                id: 'search',
                cfgKey: 'search',
                stateKey: 'SearchPanel',
                title: 'search',
                iconName: 'MagnifyingGlass',
                render: SearchPanel,
            },
            {
                id: 'annotations',
                cfgKey: 'annotations',
                stateKey: 'Annotations',
                title: 'settings_submenu_annotations',
                iconName: 'ChatCenteredText',
                render: AnnotationPanel,
            },
            {
                id: 'metadata',
                cfgKey: 'information',
                stateKey: 'MetadataPanel',
                title: 'metadata',
                iconName: 'Info',
                render: MetadataPanel,
            },
            {
                id: 'structures',
                cfgKey: 'structures',
                stateKey: 'StructuresPanel',
                title: 'structures_title',
                iconName: 'ListBullets',
                render: StructuresPanel,
            },
            {
                id: 'collection',
                cfgKey: 'collection',
                stateKey: 'CollectionPanel',
                title: 'collection_title',
                iconName: 'Folder',
                render: CollectionPanel,
            },
        ];

        const pluginPanelsAt = (pos: string) =>
            vs.pluginPanels.filter(
                (p) =>
                    p.isVisible() && vs.getPluginPosition(p.pluginId) === pos,
            );

        function buildPanels(col: Side): PanelStackItem[] {
            const out: PanelStackItem[] = [];
            for (const {
                id,
                cfgKey,
                stateKey,
                title,
                iconName,
                render,
            } of CORE_PANELS) {
                if (
                    !vs[`show${stateKey}`] ||
                    (id === 'collection' && !vs.hasCollection)
                )
                    continue;
                const pc = vs.config[cfgKey] as
                    | { position?: 'left' | 'right'; showCloseButton?: boolean }
                    | undefined;
                if ((pc?.position === 'left' ? 'left' : 'right') !== col)
                    continue;
                out.push({
                    id,
                    title: m[title](),
                    iconName,
                    render,
                    close:
                        (pc?.showCloseButton ?? true)
                            ? () => vs[`toggle${stateKey}`]()
                            : undefined,
                });
            }
            for (const p of pluginPanelsAt(col)) {
                out.push({
                    id: p.id,
                    title: p.label?.() ?? resolveChromeName(m, p.name),
                    iconDescriptor: p.iconDescriptor,
                    render: () =>
                        p.mount
                            ? pluginMountHost(
                                  () =>
                                      vs.pluginPanels.find((x) => x.id === p.id)
                                          ?.mount ?? p.mount!,
                              )
                            : document.createComment(''),
                    fills: p.fills,
                    dialog: true,
                    close:
                        (vs.config.plugins?.[p.pluginId]?.showCloseButton ??
                        true)
                            ? () => vs.setPluginOpen(p.pluginId, false)
                            : undefined,
                });
            }
            return out;
        }

        const panels = {
            left: computed(() => buildPanels('left')),
            right: computed(() => buildPanels('right')),
        };
        const bandPanels = computed(() =>
            panelsAsBand() ? [...panels.left.get(), ...panels.right.get()] : [],
        );

        const galleryExp = () => vs.showThumbnailGallery && vs.galleryExpanded;
        const galleryDock = () => vs.showThumbnailGallery && !galleryExp();
        const galleryAt = (side: string) =>
            galleryDock() && vs.dockSide === side;
        const opaqueClass = (base: string) => () =>
            cx(base, !vs.config.transparentBackground && 'opaque');
        const hasPanels = (side: Side) =>
            !panelsAsBand() && panels[side].get().length > 0;
        const sideVis = (side: Side) => galleryAt(side) || hasPanels(side);
        const dockRail = (side: Side) =>
            controls() === 'split' &&
            tbSide() === side &&
            vs.toolbarOpen &&
            (sideVis(side) || bandPanels.get().length > 0);
        const railDocked = () => dockRail('left') || dockRail('right');
        const railLeaving = signal(false);

        const dockedChrome = () =>
            cx(
                sideVis('left') && 'left',
                sideVis('right') && 'right',
                railDocked() && 'rail',
                galleryAt('top') && 'gallery-top',
                galleryAt('bottom') && 'gallery-bottom',
            );

        const floatingToolbar = () =>
            !railDocked() && !railLeaving.get() && controls() !== 'unified';
        const floatTbSide = () =>
            floatingToolbar() ? (vs.config.toolbar?.side ?? 'left') : null;

        // ── Manifest / canvas ──
        effect(() => {
            const md = vs.manifestEntry;
            const mid = props.manifestId;
            if (
                vs.pendingSearchQuery &&
                (!mid || mid === vs.manifestId) &&
                md &&
                !md.isFetching &&
                !md.error &&
                md.json
            ) {
                const q = vs.pendingSearchQuery;
                vs.pendingSearchQuery = null;
                vs.search(q);
            }
        });

        effect(() => {
            const listVal = vs.canvases;
            if (
                listVal.length > 0 &&
                vs.currentCanvasIndex < 0 &&
                !vs.manifestEntry?.isFetching
            ) {
                const id = vs.startCanvasId || getCanvasId(listVal[0]);
                if (id) vs.setCanvas(id);
            }
        });

        const curThumb = () => {
            const c = vs.canvases[vs.currentCanvasIndex];
            return c
                ? getThumbnailSrc(
                      c,
                      200,
                      vs.getSelectedChoice(getCanvasId(c) ?? ''),
                  ) || null
                : null;
        };

        const visibleCanvases = computed(() =>
            getVisibleViewerCanvases({
                canvases: vs.canvases ?? [],
                currentCanvasIndex: vs.currentCanvasIndex,
                currentCanvasId: vs.canvasId,
                viewingMode: vs.viewingMode,
                pagedOffset: vs.pagedOffset,
            }),
        );
        const renderable = computed(() =>
            visibleCanvases.get().some((c) =>
                canvasPaintsImage(c, {
                    getSelectedChoice: (id) => vs.getSelectedChoice(id),
                }),
            ),
        );
        const choiceKey = computed(() =>
            visibleCanvases
                .get()
                .map((c) => {
                    const id = getCanvasId(c) ?? '';
                    return `${id}=${vs.getSelectedChoice(id) ?? ''}`;
                })
                .join('|'),
        );
        const refitSignal = computed(() => {
            if (!renderable.get()) return null;
            const r = vs.navigationRegion;
            const rk = r ? `${r.x},${r.y},${r.width},${r.height}` : '';
            return `${vs.currentCanvasIndex}|${vs.canvasId ?? ''}|${vs.pagedOffset}|${choiceKey.get()}|${rk}`;
        });
        const unsupported = computed(() =>
            visibleCanvases.get().some((c) => isUnsupportedCanvasFor(vs, c)),
        );
        const tileErr = () => vs.tileSourceError as TileErr;
        const tileErrMsg = () => {
            const e = tileErr();
            return e?.type === 'load'
                ? e.message || 'Unable to load this image.'
                : null;
        };
        const tileErrDet = () => {
            const e = tileErr();
            return e?.type === 'load' && e.details && e.details !== tileErrMsg()
                ? e.details
                : null;
        };
        const overlayLayers = computed(() =>
            vs.overlayLayerRevision >= 0 ? vs.overlayLayers : [],
        );

        // ── View builders ──
        const gallerySlot = (
            side: Side | 'top' | 'bottom',
            onPresent?: (present: boolean) => void,
        ) => {
            const band = side === 'top' || side === 'bottom';
            const prop = band ? '--ui-gallery-band' : '--ui-gallery-rail';
            return animShow(
                () => galleryAt(side),
                () =>
                    h(
                        'div',
                        {
                            class: band ? 'gallery-band' : 'gallery-host',
                            style: () => `${prop}:${vs.galleryExtent}px`,
                        },
                        ThumbnailGallery(),
                    ),
                slide(band ? 'height' : 'width'),
                undefined,
                onPresent,
            );
        };

        const railSlot = (side: Side) =>
            animShow(
                () => dockRail(side),
                () =>
                    h(
                        'div',
                        {
                            class: opaqueClass(
                                `toolbar-rail-host rail-col rail-${side}`,
                            ),
                        },
                        h('div', 'rail-pin', Toolbar({ docked: () => true })),
                    ),
                slide('width', false),
                (leaving) => railLeaving.set(leaving),
            );

        const sideCol = (side: Side) => {
            const anchor = document.createComment('');
            const frag = document.createDocumentFragment();
            frag.appendChild(anchor);
            let live = 0;
            let col: HTMLElement | undefined;
            const onPresent = (p: boolean) => {
                live += p ? 1 : -1;
                if (!col) return;
                if (live <= 0) col.remove();
                else if (!col.parentNode)
                    anchor.parentNode?.insertBefore(col, anchor);
            };
            const el = h(
                'div',
                {
                    ref: (n: HTMLElement) => (col = n),
                    class: opaqueClass(`side-col side-col-${side}`),
                },
                animShow(
                    () => hasPanels(side),
                    () =>
                        h(
                            'div',
                            {
                                class: 'panel-host',
                                style: () =>
                                    `width:${vs.config[`${side}PanelWidth`] ?? '320px'}`,
                            },
                            PanelStack({
                                panels: () => panels[side].get(),
                                closeAlign: () =>
                                    side === 'right' && dockRail('right')
                                        ? 'start'
                                        : 'end',
                                side: () => side,
                            }),
                        ),
                    slide('width'),
                    undefined,
                    onPresent,
                ),
                gallerySlot(side, onPresent),
            );
            onCleanup(() => el.remove());
            if (live > 0) frag.insertBefore(el, anchor);
            return frag;
        };

        const pluginLayer = (pos: 'overlay' | 'bottom') =>
            list(
                () => pluginPanelsAt(pos),
                (p) => p.id,
                (getP) => {
                    const m = getP().mount;
                    return h(
                        'div',
                        pos === 'overlay' ? 'plugin-overlay' : 'plugin-bottom',
                        m ? pluginMountHost(() => getP().mount!) : null,
                    );
                },
            );

        const cover = (
            role: 'alert' | 'status',
            locked: () => boolean,
            msg: () => string | null,
            det: () => string | null,
        ) =>
            h(
                'div',
                { class: 'overlay-cover', role },
                show(curThumb, (getT) => [
                    h('img', { src: getT, alt: '', class: 'blur-bg' }),
                    h('div', 'dim-50'),
                ]),
                h(
                    'div',
                    'error-card',
                    show(
                        locked,
                        () => [
                            svg(
                                'svg',
                                {
                                    xmlns: 'http://www.w3.org/2000/svg',
                                    viewBox: '0 0 24 24',
                                    fill: 'none',
                                    stroke: 'currentColor',
                                    'stroke-width': '2',
                                    'stroke-linecap': 'round',
                                    'stroke-linejoin': 'round',
                                    class: 'warn-icon',
                                },
                                svg('rect', {
                                    x: '3',
                                    y: '11',
                                    width: '18',
                                    height: '11',
                                    rx: '2',
                                    ry: '2',
                                }),
                                svg('path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }),
                            ),
                            h('p', 'msg', () => msg() ?? ''),
                        ],
                        () => [
                            icon('ImageBroken', {
                                size: 48,
                                color: 'var(--tri-color-warning)',
                            }),
                            h('p', 'msg msg-strong', () => msg() ?? ''),
                            show(det, (d) => h('p', 'msg-details', d)),
                        ],
                    ),
                ),
            );

        const branch = computed(() => {
            const md = vs.manifestEntry;
            if (md?.isFetching) return 1;
            if (md?.error) return 2;
            if (renderable.get() || unsupported.get()) return tileErr() ? 3 : 4;
            return md ? 5 : 0;
        });

        return h(
            'div',
            {
                ref: (el: HTMLElement) => rootSig.set(el),
                id: 'triiiceratops-viewer',
                role: 'group',
                ondragover: (e: DragEvent) => {
                    if (
                        props.acceptDroppedContentState &&
                        e.dataTransfer?.types.includes('text/plain')
                    )
                        e.preventDefault();
                },
                ondrop: (e: DragEvent) => {
                    if (!props.acceptDroppedContentState) return;
                    const v = e.dataTransfer?.getData('text/plain').trim();
                    if (!v) return;
                    e.preventDefault();
                    ingested = v;
                    void ingestCS(v, true);
                },
                class: opaqueClass('viewer-root'),
                'data-controls': controls,
                'data-nav-style': navStyle,
                'data-nav-edge': navEdge,
                'data-nav-align': navAlign,
            },
            railSlot('left'),
            sideCol('left'),
            h(
                'div',
                'center-col',
                gallerySlot('top'),
                h(
                    'div',
                    { class: opaqueClass('viewer-area') },
                    keyed(
                        () => branch.get(),
                        (b) => {
                            if (b === 1)
                                return h(
                                    'div',
                                    'centered',
                                    uiSpinner({
                                        size: 'lg',
                                        style: 'color:var(--tri-color-primary-text)',
                                    }),
                                );
                            if (b === 2)
                                return h(
                                    'div',
                                    'centered error-text',
                                    () =>
                                        `${m.error_prefix()} ${vs.manifestEntry?.error ?? ''}`,
                                );
                            if (b === 3)
                                return cover(
                                    'alert',
                                    () => tileErr()?.type === 'auth',
                                    () =>
                                        tileErr()?.type === 'auth'
                                            ? m.error_auth_required()
                                            : tileErrMsg(),
                                    () =>
                                        tileErr()?.type === 'auth'
                                            ? null
                                            : tileErrDet(),
                                );
                            if (b === 4)
                                return CanvasHost({
                                    refitSignal: () => refitSignal.get(),
                                    viewerState: vs,
                                    dockedChrome,
                                });
                            if (b === 5)
                                return cover(
                                    'status',
                                    () => false,
                                    () => m.no_image_found(),
                                    () => null,
                                );
                            return null;
                        },
                    ),
                    AnnotationShapeOverlay(),
                    list(
                        () => overlayLayers.get(),
                        (l) => l.id,
                        (getL) =>
                            h(
                                'div',
                                'plugin-overlay-layer',
                                pluginMountHost(() => getL().mount),
                            ),
                    ),
                    show(floatingToolbar, () => Toolbar()),
                    pluginLayer('overlay'),
                    ViewerControls(),
                ),
                animShow(
                    () => bandPanels.get().length > 0,
                    () =>
                        h(
                            'div',
                            { class: opaqueClass('panel-band') },
                            PanelStack({
                                panels: () => bandPanels.get(),
                                closeAlign: () =>
                                    dockRail('right') ? 'start' : 'end',
                                side: () => 'bottom',
                            }),
                        ),
                    slide('height'),
                ),
                gallerySlot('bottom'),
                pluginLayer('bottom'),
                animShow(
                    galleryExp,
                    () =>
                        h(
                            'div',
                            {
                                class: () =>
                                    cx(
                                        'gallery-expanded',
                                        floatTbSide() === 'left' &&
                                            'inset-left',
                                        floatTbSide() === 'right' &&
                                            'inset-right',
                                    ),
                            },
                            ThumbnailGallery(),
                        ),
                    expandAnim,
                ),
            ),
            sideCol('right'),
            railSlot('right'),
            AnnotationOverlay({ showConnectors: () => !panelsAsBand() }),
        );
    });
}
