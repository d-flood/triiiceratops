<script lang="ts">
    import { createSubscriber } from 'svelte/reactivity';
    import {
        createViewerBinding,
        createViewerHandleSlot,
        createViewerPropApplier,
        VIEWER_ELEMENT_TAG,
        viewerElementAttributes,
        type TriiiceratopsViewerElement,
        type ViewerPropApplier,
    } from '../framework/index.js';
    import type { BuiltInTheme, ThemeConfig } from '../theme/types';
    import type { SearchProvider, ViewerConfig } from '../types/config';
    import {
        PLUGIN_ERROR_EVENT,
        type PluginError,
        type SdkPlugin,
    } from '../types/plugin';
    import { VIEWER_ERROR_EVENT, type ViewerError } from '../types/viewerError';
    import type { ViewerState } from '../state/viewer.svelte';
    import type { CanvasRegion } from '../utils/contentState';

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

    let host: TriiiceratopsViewerElement | undefined = $state();

    function wrapReactiveState(raw: ViewerState): ViewerState {
        const subscribe = createSubscriber((update) => raw.subscribe(update));
        return new Proxy(raw, {
            get(target, prop) {
                subscribe();
                const value = Reflect.get(target, prop, target);
                return typeof value === 'function' ? value.bind(target) : value;
            },
            set(target, prop, value) {
                return Reflect.set(target, prop, value, target);
            },
        });
    }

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

    let applierEntry: {
        el: TriiiceratopsViewerElement;
        applier: ViewerPropApplier;
    } | null = null;

    $effect.pre(() => {
        const el = host;
        if (!el) return;
        const slot = createViewerHandleSlot();
        const controller = createViewerBinding({ handle: slot });
        const syncState = () => {
            const h = slot.get();
            viewerState = h
                ? wrapReactiveState(h.state as ViewerState)
                : undefined;
        };
        const unsubscribe = slot.subscribe(syncState);
        controller.attach(el);
        syncState();
        return () => {
            unsubscribe();
            controller.destroy();
            viewerState = undefined;
        };
    });

    $effect.pre(() => {
        const el = host;
        if (!el) return;
        if (!applierEntry || applierEntry.el !== el) {
            applierEntry = { el, applier: createViewerPropApplier(el) };
        }
        applierEntry.applier.apply({
            manifestJson,
            themeConfig,
            config,
            initialCanvasRegion: initialCanvasRegion ?? undefined,
            plugins: Array.isArray(plugins) ? plugins : undefined,
            searchProvider,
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

<svelte:element
    this={VIEWER_ELEMENT_TAG}
    bind:this={host}
    class={className}
    style={hostStyle}
    {...attributes}
></svelte:element>
