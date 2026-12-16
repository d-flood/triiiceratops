import {
    fromSelector,
    panelAlert,
    panelField,
    reactiveLocale,
} from '@triiiceratops/plugin-kit';
import type { PluginContext } from '@triiiceratops/plugin-sdk';
import {
    getCanvasLabel,
    isUnsupportedCanvasFor,
    resolveLanguageValue,
} from 'triiiceratops/image-export';
import {
    computed,
    effect,
    h,
    pluginIcon,
    signal,
    uiButton,
    uiNativeSelect,
    untrack,
    type Computed,
} from 'triiiceratops/ui';

import {
    exportCanvasRangeAsPdf,
    normalizeCanvasRange,
    type PdfExportMessages,
} from './exportPdf';
import { DOWNLOAD_ICON } from './icons';
import { reportPdfExportError } from './reportError';
import type { PdfExportConfig, PdfExportSelection } from './types';

function parseCanvasIndex(value: string): number | null {
    if (value === '') return null;
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : null;
}

export function Panel(context: PluginContext, config: PdfExportConfig): Node {
    const { viewerState, selectors, locale } = context;
    const { t } = reactiveLocale(locale);
    const canvasList = fromSelector(selectors.select((s) => s.canvases));
    const canvases = () => canvasList() ?? [];
    const manifestId = fromSelector(selectors.select((s) => s.manifestId));

    const initial =
        viewerState.currentCanvasIndex >= 0
            ? viewerState.currentCanvasIndex
            : 0;
    const startSelection = signal<number | null>(initial);
    const endSelection = signal<number | null>(initial);
    const isExporting = signal(false);
    const errorMessage = signal('');
    const resultMessage = signal('');
    const progressMessage = signal('');
    let root!: HTMLElement;

    const canvasOptions = computed(() =>
        canvases().map((canvas, index) => ({
            label: getCanvasLabel(canvas, index),
            index,
        })),
    );
    const clamp = (value: number | null): number | null => {
        const count = canvasOptions.get().length;
        return value !== null && count
            ? Math.min(Math.max(0, value), count - 1)
            : null;
    };
    const startIndex = computed(() => clamp(startSelection.get()));
    const endIndex = computed(() => clamp(endSelection.get()));
    const normalizedRange = computed(() => {
        const start = startIndex.get();
        const end = endIndex.get();
        return start !== null && end !== null
            ? normalizeCanvasRange(start, end, canvasOptions.get().length)
            : null;
    });
    const selectedRange = computed<PdfExportSelection>(() => {
        const start = startIndex.get();
        const end = endIndex.get();
        return {
            startIndex: start,
            endIndex: end,
            startCanvas: start !== null ? (canvases()[start] ?? null) : null,
            endCanvas: end !== null ? (canvases()[end] ?? null) : null,
        };
    });

    effect(() => {
        const range = selectedRange.get();
        untrack(() => config.onSelectionChange?.(range));
    });

    // Counts pages, not canvases: an unsupported canvas exports no page.
    const selectedCount = computed(
        () =>
            (normalizedRange.get()?.indices ?? []).filter(
                (index) =>
                    !isUnsupportedCanvasFor(viewerState, canvases()[index]),
            ).length,
    );
    const disabledReason = computed(() => {
        if (!manifestId()) return t('pdf_export_disabled_no_manifest');
        if (!canvasOptions.get().length)
            return t('pdf_export_disabled_no_canvases');
        if (startIndex.get() === null || endIndex.get() === null)
            return t('pdf_export_disabled_invalid_range');
        return null;
    });
    const canExport = computed(
        () =>
            !isExporting.get() &&
            !disabledReason.get() &&
            !!normalizedRange.get(),
    );

    function updateStartIndex(value: number | null) {
        startSelection.set(value);
        const end = endSelection.peek();
        if (value !== null && end !== null && end < value)
            endSelection.set(null);
    }

    function updateEndIndex(value: number | null) {
        endSelection.set(value);
        const start = startSelection.peek();
        if (value !== null && start !== null && start > value)
            startSelection.set(null);
    }

    function getTargetWidth(): number {
        const containerWidth = viewerState.containerSize.width || 1200;
        const pixelRatio = window.devicePixelRatio || 1;
        return Math.min(
            1800,
            Math.max(1200, Math.round(containerWidth * pixelRatio)),
        );
    }

    function buildMessages(): PdfExportMessages {
        return {
            errorNoCanvases: () => t('pdf_export_error_no_canvases'),
            errorNotAvailable: () => t('pdf_export_error_not_available'),
            errorNoCanvasesExported: () =>
                t('pdf_export_error_no_canvases_exported'),
            progressCoverSheet: () => t('pdf_export_progress_cover_sheet'),
            progressCanvas: (params) => t('pdf_export_progress_canvas', params),
            progressDownload: (params) =>
                t('pdf_export_progress_download', params),
        };
    }

    async function handleExport() {
        const range = normalizedRange.peek();
        if (!range || !canExport.peek()) return;

        isExporting.set(true);
        errorMessage.set('');
        resultMessage.set('');
        progressMessage.set(t('pdf_export_progress_preparing'));

        const messages = buildMessages();
        const currentManifestId = manifestId();

        try {
            const manifestJson = viewerState.manifestEntry?.json;
            const result = await exportCanvasRangeAsPdf({
                canvases: canvases(),
                startIndex: range.startIndex,
                endIndex: range.endIndex,
                targetWidth: getTargetWidth(),
                manifestId: currentManifestId,
                manifestLabel:
                    resolveLanguageValue(manifestJson?.label) || null,
                filename: config.filename,
                getFilename: config.getFilename,
                coverSheet: config.coverSheet,
                imageRequest: config.imageRequest,
                loadImageBlob: config.loadImageBlob,
                ocrPlacementMode: config.ocrPlacementMode,
                ocrSizingMode: config.ocrSizingMode,
                ocrVisibilityMode: config.ocrVisibilityMode,
                getCanvasOcrOverlays: config.getCanvasOcrOverlays,
                getSelectedChoice: (canvasId) =>
                    viewerState.getSelectedChoice(canvasId),
                getCanvasAnnotations: async (canvasId) =>
                    currentManifestId
                        ? viewerState.ensureCanvasAnnotations(
                              currentManifestId,
                              canvasId,
                              config.ocrAnnotationSource,
                          )
                        : [],
                currentUrl: window.location.href,
                messages,
                onProgress: (message) => progressMessage.set(message),
            });

            progressMessage.set('');
            resultMessage.set(
                result.failedCanvases.length
                    ? t('pdf_export_result_partial', {
                          exportedCount: result.exportedCount,
                          failedCount: result.failedCanvases.length,
                      })
                    : t('pdf_export_result_downloaded', {
                          count: result.exportedCount,
                          filename: result.filename,
                      }),
            );
        } catch (error) {
            progressMessage.set('');
            // These two refusals already say precisely what went wrong.
            const explained =
                error instanceof Error &&
                (error.message === messages.errorNotAvailable() ||
                    error.message === messages.errorNoCanvasesExported());
            errorMessage.set(
                explained
                    ? (error as Error).message
                    : t('pdf_export_error_failed'),
            );
            reportPdfExportError(root, error, () => void handleExport());
        } finally {
            isExporting.set(false);
        }
    }

    const rangeField = (field: {
        id: string;
        label: string;
        placeholder: string;
        index: Computed<number | null>;
        isOutOfRange: (option: number) => boolean;
        update: (value: number | null) => void;
    }) =>
        panelField(
            field.id,
            () => t(field.label),
            uiNativeSelect({
                id: field.id,
                [`data-${field.id}`]: true,
                disabled: () =>
                    !canvasOptions.get().length || isExporting.get(),
                value: () => String(field.index.get() ?? ''),
                options: () => [
                    { value: '', label: t(field.placeholder), disabled: true },
                    ...canvasOptions.get().map((option) => ({
                        value: String(option.index),
                        label: `${option.index + 1}. ${option.label}`,
                        disabled: field.isOutOfRange(option.index),
                    })),
                ],
                onchange: (event: Event) =>
                    field.update(
                        parseCanvasIndex(
                            (event.currentTarget as HTMLSelectElement).value,
                        ),
                    ),
            }),
        );

    return h(
        'div',
        {
            class: 'tri-kit-panel tri-pdf',
            'data-tri-pdf': true,
            ref: (el: HTMLElement) => (root = el),
        },
        h(
            'div',
            'tri-kit-body',
            h('p', 'tri-kit-desc', () => t('pdf_export_description')),
            h(
                'div',
                'tri-kit-fields',
                rangeField({
                    id: 'tri-pdf-start',
                    label: 'pdf_export_start_canvas',
                    placeholder: 'pdf_export_start_canvas_placeholder',
                    index: startIndex,
                    isOutOfRange: (option) => {
                        const end = endIndex.get();
                        return end !== null && option > end;
                    },
                    update: updateStartIndex,
                }),
                rangeField({
                    id: 'tri-pdf-end',
                    label: 'pdf_export_end_canvas',
                    placeholder: 'pdf_export_end_canvas_placeholder',
                    index: endIndex,
                    isOutOfRange: (option) => {
                        const start = startIndex.get();
                        return start !== null && option < start;
                    },
                    update: updateEndIndex,
                }),
            ),
            h(
                'div',
                'tri-kit-card',
                h(
                    'div',
                    'tri-kit-card-body',
                    h(
                        'div',
                        'tri-pdf-summary',
                        h('span', 'tri-pdf-summary-label', () =>
                            t('pdf_export_selected_canvases'),
                        ),
                        h(
                            'span',
                            {
                                class: 'tri-pdf-summary-count',
                                'data-tri-pdf-count': true,
                            },
                            () => selectedCount.get(),
                        ),
                    ),
                    panelAlert(() => progressMessage.get(), 'info', {
                        role: 'status',
                    }),
                    panelAlert(() => resultMessage.get(), 'success', {
                        role: 'status',
                        'data-tri-pdf-result': true,
                    }),
                    panelAlert(() => errorMessage.get(), 'error', {
                        role: 'alert',
                        'data-tri-pdf-error': true,
                    }),
                    panelAlert(() => disabledReason.get()),
                ),
            ),
        ),
        h(
            'div',
            'tri-kit-footer',
            uiButton(
                {
                    variant: 'primary',
                    'data-tri-pdf-export': true,
                    disabled: () => !canExport.get(),
                    onclick: () => void handleExport(),
                },
                pluginIcon(DOWNLOAD_ICON),
                () =>
                    isExporting.get()
                        ? t('pdf_export_exporting')
                        : t('pdf_export_download'),
            ),
        ),
    );
}
