import {
    fromSelector,
    panelAlert,
    panelField,
    reactiveLocale,
} from '@triiiceratops/plugin-kit';
import type { PluginContext } from '@triiiceratops/plugin-sdk';
import {
    downloadBlob,
    getCanvasId,
    getCanvasLabel,
    resolveLanguageValue,
    type ExportSizeOption,
} from 'triiiceratops/image-export';
import {
    computed,
    effect,
    h,
    pluginIcon,
    show,
    signal,
    uiButton,
    uiNativeSelect,
    untrack,
} from 'triiiceratops/ui';

import {
    buildImageDownloadFilename,
    exportCompositeCanvas,
    exportCurrentWorld,
    exportSingleImage,
    getCanvasImageChoices,
    getImageHost,
    getVisibleCanvasesForDownload,
    isCrossOriginImageFailure,
    resolveCompositeCanvasSizeOptions,
    resolveSingleImageSizeOptions,
    resolveWorldSizeOptions,
    type ImageDownloadMode,
} from './exportImage';
import { DOWNLOAD_ICON } from './icons';
import { reportImageDownloadError } from './reportError';

function parseIndex(value: string): number {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : 0;
}

export function Panel(context: PluginContext): Node {
    const { viewerState, selectors, locale } = context;
    const { t, current: currentLocale } = reactiveLocale(locale);
    // A fresh array on every change to what the panel reads, so the computeds
    // below re-read `viewerState` exactly when one of these moves.
    const viewChange = fromSelector(
        selectors.select((s) => [
            s.canvasId,
            s.currentCanvasIndex,
            s.canvases,
            s.manifestId,
            s.viewingMode,
            s.viewingDirection,
            s.pagedOffset,
            s.preserveCanvasScale,
        ]),
    );
    const getSelectedChoice = (canvasId: string) =>
        viewerState.getSelectedChoice(canvasId);

    const isDownloading = signal(false);
    const errorMessage = signal('');
    const resultMessage = signal('');
    let root!: HTMLElement;

    const manifestLabel = computed(() => {
        viewChange();
        return (
            resolveLanguageValue(
                viewerState.manifestEntry?.json?.label,
                currentLocale(),
            ) || null
        );
    });
    const canvas = computed(() => {
        viewChange();
        return viewerState.currentCanvasIndex >= 0
            ? (viewerState.canvases[viewerState.currentCanvasIndex] ?? null)
            : null;
    });
    const canvasImages = computed(() => {
        viewChange();
        const current = canvas.get();
        return current ? getCanvasImageChoices(current, getSelectedChoice) : [];
    });
    // Every canvas laid out together (a paged spread, or continuous mode).
    const visibleCanvases = computed(() => {
        viewChange();
        return getVisibleCanvasesForDownload(viewerState);
    });
    const showComposite = computed(() => canvasImages.get().length > 1);
    const showWorld = computed(() => visibleCanvases.get().length > 1);

    // The reader's choice, falling back to "single image" while it is unavailable.
    const modeChoice = signal<ImageDownloadMode>('single');
    const mode = computed<ImageDownloadMode>(() => {
        const choice = modeChoice.get();
        if (choice === 'composite' && !showComposite.get()) return 'single';
        if (choice === 'world' && !showWorld.get()) return 'single';
        return choice;
    });

    // Defaults to the active canvas, which a paged spread need not list first,
    // and resets to it on any view change.
    const canvasPick = signal<{ view: unknown; index: number } | null>(null);
    const selectedCanvasIndex = computed(() => {
        const view = viewChange();
        const pick = canvasPick.get();
        if (pick && pick.view === view) return pick.index;
        const activeId = viewerState.canvasId;
        const index = visibleCanvases
            .get()
            .findIndex((candidate) => getCanvasId(candidate) === activeId);
        return index >= 0 ? index : 0;
    });
    const singleModeCanvas = computed(() =>
        mode.get() === 'single' && showWorld.get()
            ? (visibleCanvases.get()[selectedCanvasIndex.get()] ?? canvas.get())
            : canvas.get(),
    );
    const singleModeImages = computed(() => {
        viewChange();
        const current = singleModeCanvas.get();
        return current ? getCanvasImageChoices(current, getSelectedChoice) : [];
    });

    // Resets to the first image whenever the single-mode canvas changes.
    const imagePick = signal<{ canvas: unknown; index: number } | null>(null);
    const selectedImageIndex = computed(() => {
        const pick = imagePick.get();
        return pick && pick.canvas === singleModeCanvas.get() ? pick.index : 0;
    });

    const sizeOptions = signal<ExportSizeOption[]>([]);
    const selectedSizeIndex = signal<number | null>(null);
    const isLoadingSizes = signal(false);
    effect(() => {
        const activeCanvas = canvas.get();
        const activeMode = mode.get();
        const image =
            activeMode === 'single'
                ? singleModeImages.get()[selectedImageIndex.get()]
                : undefined;
        let cancelled = false;
        const apply = (options: ExportSizeOption[]) => {
            sizeOptions.set(options);
            selectedSizeIndex.set(options.length ? 0 : null);
        };

        apply([]);
        if (!activeCanvas) return;

        untrack(() => {
            if (activeMode === 'single') {
                if (!image) return;
                isLoadingSizes.set(true);
                resolveSingleImageSizeOptions(image)
                    .then((options) => {
                        if (!cancelled) apply(options);
                    })
                    .finally(() => {
                        if (!cancelled) isLoadingSizes.set(false);
                    });
            } else if (activeMode === 'composite') {
                apply(
                    resolveCompositeCanvasSizeOptions(
                        activeCanvas,
                        getSelectedChoice,
                    ),
                );
            } else {
                apply(resolveWorldSizeOptions(viewerState, getSelectedChoice));
            }
        });

        return () => {
            cancelled = true;
        };
    });

    const selectedSizeOption = computed(() => {
        const index = selectedSizeIndex.get();
        return index !== null ? (sizeOptions.get()[index] ?? null) : null;
    });
    const canDownload = computed(
        () =>
            !isDownloading.get() &&
            !isLoadingSizes.get() &&
            !!canvas.get() &&
            !!selectedSizeOption.get(),
    );
    const disabledReason = computed(() => {
        if (!canvas.get()) return t('image_download_disabled_no_canvas');
        if (!isLoadingSizes.get() && !sizeOptions.get().length)
            return t('image_download_disabled_no_resolution');
        return null;
    });

    /**
     * A server refusing cross-origin reads is policy, not a fault, and the one
     * failure a reader can act on, so it names the host instead of pointing at
     * the console.
     */
    function describeFailure(error: unknown): string {
        if (!isCrossOriginImageFailure(error)) {
            return t('image_download_error_failed');
        }

        const resolved =
            mode.peek() === 'single'
                ? singleModeImages.peek()[selectedImageIndex.peek()]
                : canvasImages.peek()[0];
        const host = resolved ? getImageHost(resolved) : null;

        // The browser has already logged its own CORS error, which reads as a
        // viewer defect; this is the one line saying it is not.
        // triiiceratops-console-allow — recorded in lint-allowlist.md.
        console.warn(
            '[ImageDownload] The image server refused to let this page read ' +
                'the image, so it cannot be downloaded or composited here. ' +
                "That is the image server's cross-origin policy — no " +
                "'Access-Control-Allow-Origin' header on the image response — " +
                'not a viewer error, and not something the viewer can change. ' +
                'The images still display because painting an image needs no ' +
                'such permission; reading its pixels back does.',
            {
                host,
                mode: mode.peek(),
                resolution: selectedSizeOption.peek()?.label,
                error,
            },
        );

        return host
            ? t('image_download_error_not_allowed', { host })
            : t('image_download_error_not_allowed_unknown_host');
    }

    async function handleDownload() {
        const activeCanvas = canvas.peek();
        const size = selectedSizeOption.peek();
        if (!activeCanvas || !size || !canDownload.peek()) return;

        isDownloading.set(true);
        errorMessage.set('');
        resultMessage.set('');

        try {
            const activeMode = mode.peek();
            let blob: Blob;
            let downloadCanvas = activeCanvas;

            if (activeMode === 'single') {
                downloadCanvas = singleModeCanvas.peek();
                const image =
                    singleModeImages.peek()[selectedImageIndex.peek()];
                if (!image) return;
                blob = await exportSingleImage(image, size);
            } else if (activeMode === 'composite') {
                blob = await exportCompositeCanvas(activeCanvas, size, {
                    getSelectedChoice,
                });
            } else {
                blob = await exportCurrentWorld(viewerState, size, {
                    getSelectedChoice,
                });
            }

            const filename = buildImageDownloadFilename(
                getCanvasLabel(
                    downloadCanvas,
                    viewerState.currentCanvasIndex,
                    locale.current,
                ),
                activeMode,
                // A single image is whatever the service sent; naming a JPEG
                // `.png` misleads every tool downstream.
                blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png',
                manifestLabel.peek(),
            );
            downloadBlob(blob, filename);
            resultMessage.set(
                t('image_download_result_downloaded', { filename }),
            );
        } catch (error) {
            errorMessage.set(describeFailure(error));
            reportImageDownloadError(root, error, () => void handleDownload());
        } finally {
            isDownloading.set(false);
        }
    }

    const field = (
        id: string,
        label: string,
        control: {
            value: () => string;
            options: () => {
                value: string;
                label: string;
                disabled?: boolean;
            }[];
            disabled: () => boolean;
            onPick: (value: string) => void;
            attrs?: Record<string, unknown>;
        },
    ) =>
        panelField(
            id,
            () => t(label),
            uiNativeSelect({
                ...control.attrs,
                id,
                'aria-label': () => t(label),
                disabled: control.disabled,
                value: control.value,
                options: control.options,
                onchange: (event: Event) =>
                    control.onPick(
                        (event.currentTarget as HTMLSelectElement).value,
                    ),
            }),
        );

    return h(
        'div',
        {
            class: 'tri-kit-panel tri-id',
            'data-tri-id': true,
            'data-panel-id': 'image-download',
            ref: (el: HTMLElement) => (root = el),
        },
        h(
            'div',
            'tri-kit-body',
            h('p', 'tri-kit-desc', () => t('image_download_description')),
            h(
                'div',
                'tri-kit-fields',
                show(
                    () => showComposite.get() || showWorld.get(),
                    () =>
                        field('tri-id-mode', 'image_download_mode', {
                            attrs: { 'data-tri-id-mode': true },
                            disabled: () => isDownloading.get(),
                            value: () => mode.get(),
                            options: () => [
                                ...(showComposite.get()
                                    ? [
                                          {
                                              value: 'composite',
                                              label: t(
                                                  'image_download_mode_composite',
                                              ),
                                          },
                                      ]
                                    : []),
                                {
                                    value: 'single',
                                    label: t('image_download_mode_single'),
                                },
                                ...(showWorld.get()
                                    ? [
                                          {
                                              value: 'world',
                                              label: t(
                                                  'image_download_mode_world',
                                              ),
                                          },
                                      ]
                                    : []),
                            ],
                            onPick: (value) =>
                                modeChoice.set(value as ImageDownloadMode),
                        }),
                ),
                show(
                    () => mode.get() === 'single' && showWorld.get(),
                    () =>
                        field('tri-id-canvas', 'image_download_canvas', {
                            disabled: () => isDownloading.get(),
                            value: () => String(selectedCanvasIndex.get()),
                            options: () =>
                                visibleCanvases.get().map((visible, index) => ({
                                    value: String(index),
                                    label: getCanvasLabel(visible, index),
                                })),
                            onPick: (value) =>
                                canvasPick.set({
                                    view: viewChange(),
                                    index: parseIndex(value),
                                }),
                        }),
                ),
                show(
                    () =>
                        mode.get() === 'single' &&
                        singleModeImages.get().length > 1,
                    () =>
                        field('tri-id-image', 'image_download_image', {
                            disabled: () => isDownloading.get(),
                            value: () => String(selectedImageIndex.get()),
                            options: () =>
                                singleModeImages.get().map((image, index) => ({
                                    value: String(index),
                                    label:
                                        image.label ??
                                        `${t('image_download_image')} ${index + 1}`,
                                })),
                            onPick: (value) =>
                                imagePick.set({
                                    canvas: singleModeCanvas.peek(),
                                    index: parseIndex(value),
                                }),
                        }),
                ),
                field('tri-id-resolution', 'image_download_resolution', {
                    attrs: { 'data-tri-id-resolution': true },
                    disabled: () =>
                        isDownloading.get() ||
                        isLoadingSizes.get() ||
                        !sizeOptions.get().length,
                    value: () => String(selectedSizeIndex.get() ?? ''),
                    options: () => [
                        {
                            value: '',
                            label: t('image_download_resolution_placeholder'),
                            disabled: true,
                        },
                        ...sizeOptions.get().map((option, index) => ({
                            value: String(index),
                            label: option.label,
                        })),
                    ],
                    onPick: (value) => selectedSizeIndex.set(parseIndex(value)),
                }),
            ),
            show(
                () =>
                    resultMessage.get() ||
                    errorMessage.get() ||
                    disabledReason.get(),
                () =>
                    h(
                        'div',
                        'tri-kit-card',
                        h(
                            'div',
                            'tri-kit-card-body',
                            panelAlert(() => resultMessage.get(), 'success', {
                                'data-tri-id-result': true,
                            }),
                            panelAlert(() => errorMessage.get(), 'error', {
                                'data-tri-id-error': true,
                            }),
                            panelAlert(() => disabledReason.get()),
                        ),
                    ),
            ),
        ),
        h(
            'div',
            'tri-kit-footer',
            uiButton(
                {
                    variant: 'primary',
                    'data-tri-id-download': true,
                    disabled: () => !canDownload.get(),
                    onclick: () => void handleDownload(),
                },
                pluginIcon(DOWNLOAD_ICON),
                () =>
                    isDownloading.get()
                        ? t('image_download_downloading')
                        : t('image_download_download'),
            ),
        ),
    );
}
