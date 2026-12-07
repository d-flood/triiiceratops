<script module lang="ts">
    import { createSubscriber } from 'svelte/reactivity';
    import { VIEWER_ELEMENT_TAG } from '../framework/registration.js';
    import { VIEWER_READ_HOOK } from '../types/viewerElement.js';

    type WatchSource = (source: object, onChange: () => void) => () => void;
    type ReadHookInstaller = (hook: (source: object) => void) => WatchSource;

    const subscribers = new WeakMap<object, () => void>();
    let bridged = false;

    /** Makes every signal-backed viewer-state read in Svelte markup or a `$derived` reactive. */
    function bridgeReactivity(): void {
        if (bridged) return;
        const owner = customElements.get(VIEWER_ELEMENT_TAG) as
            | Partial<Record<symbol, ReadHookInstaller>>
            | undefined;
        const install = owner?.[VIEWER_READ_HOOK];
        if (!install) return;
        bridged = true;
        const watch: WatchSource = install((source) => {
            let subscribe = subscribers.get(source);
            if (!subscribe) {
                subscribe = createSubscriber((update) => watch(source, update));
                subscribers.set(source, subscribe);
            }
            subscribe();
        });
    }
</script>

<script lang="ts">
    import { untrack } from 'svelte';
    import {
        createViewerPropApplier,
        type ViewerPropApplier,
    } from '../framework/applier.js';
    import { viewerElementAttributes } from '../framework/props.js';
    import { ensureViewerElementRegistered } from '../framework/registration.js';
    import { logger } from '../logging/logger.js';
    import type { BuiltInTheme, ThemeConfig } from '../theme/types.js';
    import type { SearchProvider, ViewerConfig } from '../types/config.js';
    import {
        PLUGIN_ERROR_EVENT,
        type PluginError,
        type SdkPlugin,
    } from '../types/plugin.js';
    import {
        VIEWER_STATE_AVAILABLE_EVENT,
        type TriiiceratopsViewerElement,
    } from '../types/viewerElement.js';
    import {
        VIEWER_ERROR_EVENT,
        type ViewerError,
    } from '../types/viewerError.js';
    import type { ViewerState } from '../state/viewer.js';
    import type { CanvasRegion } from '../utils/contentState.js';

    interface Props {
        manifestId?: string;
        manifestJson?: any;
        canvasId?: string;
        contentState?: string;
        readContentStateFromUrl?: boolean;
        writeContentStateToUrl?: boolean;
        contentStateUrlParam?: string;
        acceptDroppedContentState?: boolean;
        plugins?: readonly SdkPlugin[] | null | boolean;
        theme?: BuiltInTheme;
        themeConfig?: ThemeConfig;
        config?: ViewerConfig;
        searchProvider?: SearchProvider | null;
        /** Bindable viewer state instance for external access (Svelte consumers) */
        viewerState?: ViewerState;
        initialCanvasRegion?: CanvasRegion | null;
        onpluginerror?: (error: PluginError) => void;
        onviewererror?: (error: ViewerError) => void;
        class?: string;
        style?: string;
    }

    let {
        manifestId,
        manifestJson,
        canvasId,
        contentState,
        readContentStateFromUrl = false,
        writeContentStateToUrl = false,
        contentStateUrlParam,
        acceptDroppedContentState = false,
        plugins,
        theme,
        themeConfig,
        config,
        searchProvider = null,
        viewerState = $bindable(),
        initialCanvasRegion = null,
        onpluginerror,
        onviewererror,
        class: className,
        style,
    }: Props = $props();

    let host: HTMLElement | undefined = $state();

    // Starts the manifest request while the element bundle is still downloading, instead of after it.
    const elementPending =
        typeof customElements === 'undefined' ||
        !customElements.get(VIEWER_ELEMENT_TAG);
    const preloadManifest = $derived(
        elementPending &&
            !viewerState &&
            !!manifestId &&
            !manifestJson &&
            !contentState &&
            !readContentStateFromUrl &&
            !config?.requests?.headers,
    );

    const attributes = $derived(
        viewerElementAttributes({
            manifestId,
            canvasId,
            theme,
            contentState,
            readContentStateFromUrl,
            writeContentStateToUrl,
            contentStateUrlParam,
            acceptDroppedContentState,
        }),
    );

    const hostStyle = $derived(
        style
            ? `display:block;width:100%;height:100%;${style}`
            : 'display:block;width:100%;height:100%',
    );

    $effect.pre(() => {
        const el = host as TriiiceratopsViewerElement | undefined;
        if (!el) return;
        const adopt = (state: ViewerState) => {
            bridgeReactivity();
            viewerState = state;
        };
        const onAvailable = (event: Event) => {
            const state = (event as CustomEvent<ViewerState>).detail;
            if (state) adopt(state);
        };
        el.addEventListener(VIEWER_STATE_AVAILABLE_EVENT, onAvailable);
        ensureViewerElementRegistered().catch((error: unknown) =>
            logger.error('registration failed', error),
        );
        const existing = untrack(() => el.viewerState);
        if (existing) adopt(existing);
        return () => {
            el.removeEventListener(VIEWER_STATE_AVAILABLE_EVENT, onAvailable);
            viewerState = undefined;
        };
    });

    let appliedAttributes: Record<string, string> = {};
    $effect.pre(() => {
        const el = host;
        const next = attributes;
        if (!el) return;
        for (const name in appliedAttributes)
            if (!(name in next)) el.removeAttribute(name);
        for (const name in next)
            if (appliedAttributes[name] !== next[name])
                el.setAttribute(name, next[name]);
        appliedAttributes = next;
    });

    let applierEntry: {
        el: HTMLElement;
        applier: ViewerPropApplier;
    } | null = null;

    $effect.pre(() => {
        const el = host as TriiiceratopsViewerElement | undefined;
        if (!el) return;
        const props = {
            manifestJson,
            themeConfig,
            config,
            initialCanvasRegion: initialCanvasRegion ?? undefined,
            plugins: Array.isArray(plugins) ? plugins : undefined,
            searchProvider,
        };
        untrack(() => {
            if (!applierEntry || applierEntry.el !== el) {
                applierEntry = { el, applier: createViewerPropApplier(el) };
            }
            applierEntry.applier.apply(props);
        });
    });

    $effect(() => {
        const el = host;
        const onPlugin = onpluginerror;
        const onViewer = onviewererror;
        if (!el || (!onPlugin && !onViewer)) return;

        const handlePlugin = (e: Event) =>
            onPlugin?.((e as CustomEvent<PluginError>).detail);
        const handleViewer = (e: Event) =>
            onViewer?.((e as CustomEvent<ViewerError>).detail);

        if (onPlugin) el.addEventListener(PLUGIN_ERROR_EVENT, handlePlugin);
        if (onViewer) el.addEventListener(VIEWER_ERROR_EVENT, handleViewer);
        return () => {
            if (onPlugin)
                el.removeEventListener(PLUGIN_ERROR_EVENT, handlePlugin);
            if (onViewer)
                el.removeEventListener(VIEWER_ERROR_EVENT, handleViewer);
        };
    });
</script>

<svelte:head>
    {#if preloadManifest}
        <link
            rel="preload"
            as="fetch"
            href={manifestId}
            crossorigin={config?.requests?.withCredentials
                ? 'use-credentials'
                : 'anonymous'}
        />
    {/if}
</svelte:head>

<triiiceratops-viewer bind:this={host} class={className} style={hostStyle}
></triiiceratops-viewer>
