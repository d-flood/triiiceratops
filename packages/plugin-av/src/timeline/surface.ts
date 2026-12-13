/** Waveform drawing surface; built only once peaks resolve. */

import {
    clipLaneWindow,
    createLaneCanvas,
    laneContext,
    laneScale,
    placeLaneCanvas,
    resolvedColor,
    type LaneWindow,
    type VisibleBox,
} from './lane';
import type { StageRect } from '../mediaStage';
import { peaksDuration, type Peaks } from './peaks';
import { drawWaveform } from './render';

export type { VisibleBox };

/** The static scrubber strip's rendering size, in device-independent pixels. */
const STRIP_WIDTH = 800;
const STRIP_HEIGHT = 40;

/** Colours are read off the lane so the waveform inherits the viewer's theme. */
const WAVE_COLOR = 'var(--tri-color-primary-text, #6ea8fe)';
const PLAYHEAD_COLOR = 'var(--tri-content, #fff)';
const CASING_COLOR = 'var(--tri-panel-bg, #1c1c1c)';

export interface WaveformSurface {
    /**
     * Position the surface for a lane box, or take it off screen when the lane
     * is not placed. `lane` is in the overlay container's coordinates.
     */
    place(lane: StageRect | null, visible: VisibleBox): void;
    /** Adopt the peaks the chunk resolved; repaints on the next `paint`. */
    setPeaks(peaks: Peaks): void;
    /** Redraw at this playhead position, in seconds of the canvas timeline. */
    paint(currentTime: number): void;
    destroy(): void;
}

export function createWaveformSurface(
    lane: HTMLElement,
    duration: () => number | null,
): WaveformSurface {
    const canvas = createLaneCanvas(lane, 'tri-av-waveform', 'av-waveform');

    let peaks: Peaks | null = null;
    let view: LaneWindow | null = null;

    return {
        place(rect: StageRect | null, visible: VisibleBox): void {
            view = clipLaneWindow(rect, visible, duration());
            placeLaneCanvas(canvas, view);
        },

        setPeaks(resolved: Peaks): void {
            peaks = resolved;
        },

        paint(currentTime: number): void {
            if (!peaks || !view || canvas.hidden) return;
            const scale = laneScale();
            const ctx = laneContext(canvas, view, scale);
            if (!ctx) return;

            drawWaveform(ctx, peaks, {
                width: view.width,
                height: view.height,
                scale,
                startTime: view.startTime,
                endTime: view.endTime,
                duration: view.duration,
                playhead: currentTime,
                waveColor: resolvedColor(lane, WAVE_COLOR),
                playheadColor: resolvedColor(lane, PLAYHEAD_COLOR),
                casingColor: resolvedColor(lane, CASING_COLOR),
            });
        },

        destroy(): void {
            canvas.remove();
            peaks = null;
        },
    };
}

/**
 * The static scrubber strip: the WHOLE peaks range, drawn once into an
 * offscreen surface and handed back as a data URL for the scrubber's background.
 *
 * A picture rather than a live surface because it never changes and never
 * responds: the played fill, the buffered spans and the thumb are what move over
 * it, and they are the scrubber's own DOM. It is how waveform data reaches a
 * video canvas, which gets no timeline lane in v1.
 */
export function renderPeaksStrip(peaks: Peaks): string | null {
    // A literal rather than a theme token: the strip is drawn offscreen, where
    // there is no element to resolve a custom property against, and it always
    // sits on the transport's own dark chrome. Translucent so the played fill
    // and the buffered spans stay legible through it.
    const color = 'rgb(255 255 255 / 0.4)';

    const canvas = document.createElement('canvas');
    canvas.width = STRIP_WIDTH;
    canvas.height = STRIP_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    drawWaveform(ctx, peaks, {
        width: STRIP_WIDTH,
        height: STRIP_HEIGHT,
        scale: 1,
        startTime: 0,
        // The strip is the whole clip and nothing positions anything against
        // it, so the peaks' own duration is the only timeline it needs.
        endTime: peaksDuration(peaks),
        duration: peaksDuration(peaks),
        playhead: null,
        waveColor: color,
        playheadColor: color,
        casingColor: color,
    });

    try {
        return canvas.toDataURL('image/png');
    } catch {
        return null;
    }
}
