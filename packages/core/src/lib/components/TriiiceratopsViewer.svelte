<script module lang="ts">
    import { viewerShell } from '../framework/shell.js';
    import { VIEWER_ELEMENT_TAG } from '../framework/registration.js';
    import { bridgeReactivity, readHookOf } from './reactivityBridge.js';
</script>

<script lang="ts">
    import { untrack } from 'svelte';
    import {
        createViewerPropApplier,
        type ViewerPropApplier,
    } from '../framework/applier.js';
    import {
        viewerElementAttributes,
        type ViewerAttributeProps,
    } from '../framework/props.js';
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
    import { manifestsState } from '../state/manifests.js';
    import { copyJson } from '../utils/sameJson.js';
    import type { ViewerState } from '../state/viewer.js';
    import type { CanvasRegion } from '../utils/contentState.js';

    interface Props extends Omit<ViewerAttributeProps, 'theme'> {
        /** Inline IIIF Manifest, as parsed JSON. */
        manifestJson?: any;
        /** Built-in theme name. Unset paints the defaults, which are `light`. */
        theme?: BuiltInTheme;
        /** Custom theme configuration to override the base theme's values. */
        themeConfig?: ThemeConfig;
        /** Configuration options for the viewer UI */
        config?: ViewerConfig;
        /**
         * Framework-neutral SDK plugins. Activation lifetime is keyed to plugin
         * identity, so re-supplying an equal list leaves running plugins untouched.
         */
        plugins?: readonly SdkPlugin[] | null | boolean;
        /** Host-supplied custom search backend, or `null` for the built-in path. */
        searchProvider?: SearchProvider | null;
        /** Bindable viewer state instance for external access (Svelte consumers) */
        viewerState?: ViewerState;
        /** Region of the first canvas to frame on load. */
        initialCanvasRegion?: CanvasRegion | null;
        /**
         * Host callback for the structured plugin-failure channel. Called with
         * the SAME {@link PluginError} object dispatched as the bubbling,
         * composed `pluginerror` CustomEvent from the viewer root, so a host
         * can present or report the failure and call `retry()`.
         */
        onpluginerror?: (error: PluginError) => void;
        /**
         * Host callback for the structured viewer-failure channel. Called with
         * the SAME {@link ViewerError} object dispatched as the bubbling,
         * composed `viewererror` CustomEvent from the viewer root, so a host
         * can present or report actionable configuration, content, and
         * operation failures without scraping the console.
         */
        onviewererror?: (error: ViewerError) => void;
        /** Whether to automatically register the custom element. A registration elsewhere still upgrades this host. */
        autoRegister?: boolean;
        /** Class for the `<triiiceratops-viewer>` element. */
        class?: string;
        /** Inline style for the element, applied after its full-size defaults. */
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
        autoRegister = true,
        class: className,
        style,
    }: Props = $props();

    let host: HTMLElement | undefined = $state();

    const elementPending =
        typeof customElements === 'undefined' ||
        !customElements.get(VIEWER_ELEMENT_TAG);
    // Only the HTML parser attaches declarative shadow roots; innerHTML warns.
    const shell = untrack(() =>
        typeof document === 'undefined' ? viewerShell(theme) : '',
    );
    const effectiveJson = $derived(
        manifestJson ??
            (manifestId && typeof document !== 'undefined'
                ? manifestsState.getManifestEntry(manifestId)?.json
                : undefined),
    );
    const preloadManifest = $derived(
        autoRegister &&
            elementPending &&
            !viewerState &&
            !!manifestId &&
            !effectiveJson &&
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
            bridgeReactivity(
                readHookOf(customElements.get(VIEWER_ELEMENT_TAG)),
            );
            viewerState = state;
        };
        const onAvailable = (event: Event) => {
            const state = (event as CustomEvent<ViewerState>).detail;
            if (state) adopt(state);
        };
        el.addEventListener(VIEWER_STATE_AVAILABLE_EVENT, onAvailable);
        const existing = untrack(() => el.viewerState);
        if (existing) adopt(existing);
        return () => {
            el.removeEventListener(VIEWER_STATE_AVAILABLE_EVENT, onAvailable);
            viewerState = undefined;
        };
    });

    $effect.pre(() => {
        if (!host || !autoRegister) return;
        ensureViewerElementRegistered().catch((error: unknown) =>
            logger.error('registration failed', error),
        );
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

    // The element compares by identity and cannot track Svelte proxy mutations.
    const viewerConfig = $derived(copyJson(config));
    const viewerTheme = $derived(copyJson(themeConfig));
    const viewerRegion = $derived(
        initialCanvasRegion ? { ...initialCanvasRegion } : undefined,
    );
    const viewerPlugins = $derived(
        Array.isArray(plugins) ? [...plugins] : undefined,
    );

    let applierEntry: {
        el: HTMLElement;
        applier: ViewerPropApplier;
    } | null = null;

    $effect.pre(() => {
        const el = host as TriiiceratopsViewerElement | undefined;
        if (!el) return;
        const props = {
            manifestJson: effectiveJson,
            themeConfig: viewerTheme,
            config: viewerConfig,
            initialCanvasRegion: viewerRegion,
            plugins: viewerPlugins,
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

<triiiceratops-viewer
    bind:this={host}
    class={className}
    style={hostStyle}
    {...typeof document === 'undefined' ? attributes : {}}
>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- Keep the static, parser-consumed template opaque to hydration. -->
    {@html shell}
</triiiceratops-viewer>
