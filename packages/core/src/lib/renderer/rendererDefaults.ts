/**
 * The renderer's shipped defaults.
 *
 * Every numeric threshold here is **provisional**. They are defensible starting
 * points, not measurements, and they are planner inputs precisely so they can
 * be tuned without restructuring anything. Tests supply their own values rather
 * than asserting these, so tuning them can never silently rewrite what a test
 * proves.
 */

import type { PlannerBudgets } from './types.js';

/**
 * Ceiling, in bytes, on everything the tile scheduler holds decoded — the
 * required set plus the **opportunistic cache**.
 *
 * In BYTES rather than in tiles, deliberately: a count-based cache varies its
 * footprint by more than an order of magnitude with a server-side tile-size
 * choice it does not control, which is what the path this replaces did.
 */
export const DESKTOP_BYTE_BUDGET = 128 * 1024 * 1024;

/**
 * The same ceiling on a phone, where the browser will kill a tab for far less
 * and decoded images do not show up in any heap metric that would have warned
 * first.
 */
export const MOBILE_BYTE_BUDGET = 48 * 1024 * 1024;

/**
 * The media query that picks between the two ceilings.
 *
 * A statement about the INPUT, not about the user agent: this is the one
 * question a device sniff would have been asked, and `(pointer: coarse)` is the
 * only form of it the platform answers honestly. The previous renderer's
 * device-sniffing *drawer* selection is gone outright; a memory ceiling is a
 * different question, and it is one the platform has an API for.
 */
export const MOBILE_BUDGET_QUERY = '(pointer: coarse) and (hover: none)';

/**
 * Which byte ceiling this device gets.
 *
 * Takes the matcher rather than reaching for `window.matchMedia` itself, so it
 * is a pure function with an ordinary unit test and so nothing in the
 * renderer's module graph touches a browser global at module scope — the
 * whole of what SSR-safety reduces to for first-party code.
 */
export function resolveByteBudget(matches: (query: string) => boolean): number {
    return matches(MOBILE_BUDGET_QUERY)
        ? MOBILE_BYTE_BUDGET
        : DESKTOP_BYTE_BUDGET;
}

export const DEFAULT_BUDGETS: PlannerBudgets = {
    /**
     * The desktop ceiling. The host replaces it with
     * {@link resolveByteBudget}'s answer once it has a window to ask; this is
     * what a caller that never mounts (the server) would have used.
     */
    byteBudget: DESKTOP_BYTE_BUDGET,
    /** The viewport rect inflated by this factor is the residency margin. */
    marginFactor: 1.5,
    /** `effectiveSize` in CSS px at or above which a canvas holds a pyramid. */
    pyramidThreshold: 320,
    /** `effectiveSize` in CSS px below which a canvas is a layout rect only. */
    boxThreshold: 24,
    /**
     * Carried forward from the previous renderer unchanged, unlike every other number
     * here: it governs level promotion, so changing it would visibly shift
     * sharpness-versus-speed at the same time as the renderer swap and make
     * "is this better?" unanswerable.
     */
    minPixelRatio: 0.5,
    /**
     * 16 megapixels — 64 MB decoded — for one **size-ladder source** rung.
     *
     * Comfortably above an ordinary manuscript scan (a 4000x3000 page is 12 MP,
     * and must not be capped) and far below the 100+ megapixel level0 scans that
     * are the reason this exists at all.
     */
    maxDecodedPixels: 16 * 1024 * 1024,
};

/**
 * The box a canvas gets when nothing at all is known about its shape: no
 * declared dimensions, no fetched service facts, and no sibling to take a
 * median from.
 *
 * Square, and its absolute size does not matter — a world of one such canvas is
 * fitted to the viewport, and a world with siblings never reaches this rung. It
 * is a plausible page size so that nothing downstream which stumbles on it
 * divides by something absurd. What matters is that there IS one: dropping the
 * canvas instead looks like a safe refusal and is a dead end, because an
 * unlaid-out canvas gets no tier, therefore no metadata request, therefore no
 * reflow, so the folio a fetch would have sized is blank permanently rather
 * than briefly.
 */
export const UNSIZED_CANVAS_PLACEHOLDER = { width: 1000, height: 1000 };

/**
 * The box a **duration-only** canvas gets when nothing else declares one: a
 * canvas with a duration, no dimensions, no picture core can paint, and no
 * companion Canvas to take a rect from — an audio recording, in other words.
 *
 * Not a shape at all, strictly: there is no picture, so the only thing that
 * will ever occupy the rect is a timeline, and an AV plugin's audio stage fills
 * it with exactly that (`plugin-av/stageLayout.stageLayoutKind`, the `audio`
 * layout). {@link UNSIZED_CANVAS_PLACEHOLDER}'s square answers a different
 * question — a shape nobody stated and something may yet report — and would ask
 * the reader to accept a waveform lane as tall as a page.
 *
 * Only the ratio matters, since a world of one such canvas is fitted to the
 * viewport. **It is the surface's own ratio**, which makes the fit land on the
 * whole surface: full width and full height at the same scale, so a lone
 * recording opens as a timeline filling the viewer rather than as a band across
 * the middle of it. Zooming from there widens the rect past the surface while
 * the vertical stays covered, which is the temporal zoom a waveform wants — and
 * `planScene.laneWorld` is what stops the reader zooming back out of it or panning
 * off it vertically.
 *
 * Deriving the box from the surface is the one place world layout consults the
 * viewer's shape. It is confined to this rung on purpose: every canvas with a
 * picture — a declared size, a service that reported one, a companion Canvas, a
 * sized sibling — is laid out before reaching it, so nothing whose geometry
 * means anything can be reshaped by a window resize.
 */
export const DURATION_ONLY_CANVAS_WIDTH = 1000;

/**
 * The ratio {@link DURATION_ONLY_CANVAS_WIDTH} takes before the surface has been
 * measured — a strip, so a canvas laid out during SSR or in the frame before the
 * first `measure` is still not a page-shaped nothing.
 */
export const DURATION_ONLY_CANVAS_ASPECT = 0.16;

/**
 * The gutter between adjacent canvases, as a fraction of the median laid-out
 * canvas extent along the axis the world flows in.
 *
 * The same 1.25% the shared layout function's own default gap expresses. That
 * default is an absolute length for a caller whose world is normalized so a
 * canvas is one unit wide — the export path — and is the literal 0.0125 in
 * `components/canvasLayout`. Expressed as a fraction here because this
 * renderer's world is canvas space, where the same number would be a sub-pixel
 * hairline. Two spellings of one figure, and the only two callers there are.
 *
 * Deliberately NOT a member of {@link DEFAULT_BUDGETS}: it decides where
 * canvases are, and tuning the byte and threshold budgets must not
 * move the layout as a side effect.
 */
export const MULTI_CANVAS_GAP_FRACTION = 0.0125;

/**
 * The bounded in-flight tile window.
 *
 * The previous renderer capped concurrency at nothing at all (`imageLoaderLimit:
 * 0`) while requesting at most one new tile per frame (`maxTilesPerFrame: 1`) —
 * slow to ask, then all at once. A window is the other way round: ask for
 * everything immediately, let at most this many be outstanding.
 *
 * Six is measured, not guessed: `time_to_first_tile` at 6, 8 and 12 over two
 * separate 9-run passes put 12 about 6 ms ahead of 6 each time, well inside
 * the ~20 ms run-to-run spread, so no larger window earned the change.
 */
export const TILE_IN_FLIGHT_LIMIT = 6;

/**
 * The bounded in-flight `info.json` window.
 *
 * The tier and the view-stable gate decide WHICH canvases may ask; this decides
 * how many may ask at once, and without it the two together are only a delay.
 * At the derived zoom floor roughly fifty canvases sit in the residency window,
 * every one of them is thumbnail tier, and a level0 manifest resolves every one
 * of them to "fetch `info.json`" — so the first frame after a flick settles
 * would start fifty simultaneous metadata requests. This window turns that
 * fetch storm into arrivals one frame later rather than not at all, under the
 * same gate and concurrency cap as thumbnail fetches.
 *
 * The same number as {@link TILE_IN_FLIGHT_LIMIT} and for the same reason,
 * spelled separately because metadata and tiles are two windows: they are
 * different servers' worth of latency and either may be tuned without the
 * other.
 */
export const METADATA_IN_FLIGHT_LIMIT = 6;

/**
 * How many times a tile URL may fail before it is permanently dead. Two is one
 * retry — enough for a blip, and short of re-requesting a 404 every frame it is
 * visible.
 */
export const TILE_MAX_ATTEMPTS = 2;

/**
 * Backing-store cap. Above 2 the extra pixels cost memory and fill rate far out
 * of proportion to what anyone can see.
 */
export const MAX_DEVICE_PIXEL_RATIO = 2;

/**
 * Wheel-zoom time constant, in seconds: the time in which the remaining log-scale
 * distance falls to 1/e. Short — wheel input is animated, but only just, so it
 * reads as smoothing rather than as lag.
 *
 * There is deliberately **no** trackpad-versus-mouse detection: all wheel input
 * is animated with this one constant. The usual heuristics are unreliable and
 * the branch is a permanent source of hardware-specific bugs.
 */
export const WHEEL_TIME_CONSTANT = 0.09;

/**
 * Pixels of normalized `deltaY` that count as one wheel **notch** — the detent
 * of a classic mouse wheel, which reports ~100 px in pixel delta mode.
 *
 * This is the unit the per-notch zoom knob is expressed in, not a claim about
 * anyone's hardware. A trackpad emits a stream of much smaller deltas and never
 * produces a notch at all; it simply covers the same 100 px over several events
 * and gets the same zoom for the same scroll distance. That is the whole reason
 * the rate is per-pixel underneath: it makes the two devices agree without
 * anything having to know which one is in use.
 */
export const WHEEL_NOTCH_PIXELS = 100;

/**
 * Zoom factor for one wheel notch, and the default behind
 * `ViewerConfig.renderer.zoomPerWheelNotch`. About five notches to double.
 *
 * Deliberately gentler than {@link DEFAULT_ZOOM_PER_CLICK}: a wheel is rolled
 * continuously and a trackpad even more so, so the per-notch step is the one
 * the reader lands on repeatedly while hunting for a scale, where a button
 * press is a single deliberate act. Converted to the per-pixel rate the wheel
 * handler needs by `viewportMath.wheelZoomRate`.
 */
export const DEFAULT_ZOOM_PER_WHEEL_NOTCH = 1.15;

/**
 * Pixels one `DOM_DELTA_LINE` unit stands for.
 *
 * A mouse-wheel notch is 3 lines in line mode (Firefox on a classic wheel)
 * where it is {@link WHEEL_NOTCH_PIXELS} in pixel mode, so a third of a notch
 * keeps one notch worth the same zoom everywhere. See
 * `viewportMath.normalizeWheelDelta` — this is the unit the event declares, not
 * a guess about the hardware.
 */
export const WHEEL_LINE_PIXELS = WHEEL_NOTCH_PIXELS / 3;

/**
 * Pixels one `DOM_DELTA_PAGE` unit stands for. Rare (mostly assistive and
 * remote-desktop stacks); a page is treated as a screenful of lines.
 */
export const WHEEL_PAGE_PIXELS = WHEEL_LINE_PIXELS * 24;

/**
 * How far past a whole-canvas fit the viewer may zoom in, as a multiple of the
 * fit scale, and the default behind `ViewerConfig.renderer.maxZoomFactor`.
 *
 * The ceiling's answer for a source with fewer pixels than its viewport: there
 * is no resolution left to reach, so a fit-relative allowance is the only one
 * that lets such a scan be inspected. A ceiling measured in fits falls as the
 * source grows and so cannot serve a deep scan — {@link MAX_ZOOM_PIXEL_RATIO}
 * does, and `viewportMath.zoomRange` takes whichever is more generous.
 */
export const MAX_ZOOM_FACTOR = 8;

/**
 * How far past 1:1 the reader may magnify a source pixel, as device pixels per
 * pixel the source actually has, and the default behind
 * `ViewerConfig.renderer.maxZoomPixelRatio`.
 *
 * The mirror of {@link DEFAULT_BUDGETS}'s `minPixelRatio`: that is the fewest
 * device pixels a source pixel may cover before the planner fetches a finer
 * level, this the most before the viewer stops zooming. Independent of viewport
 * size, so the same material zooms to the same depth on a phone and a desktop.
 *
 * `2` lets a source pixel cover a 2x2 block of device pixels — past 1:1,
 * because stopping exactly there makes the finest level unreachable in
 * practice, and short of visible interpolation.
 */
export const MAX_ZOOM_PIXEL_RATIO = 2;

/**
 * How small a canvas may get, as a fraction of the scale at which it exactly
 * **fits** the viewport: **half**, so the reader can zoom out until the canvas
 * covers half the viewport and no further.
 *
 * Two properties, and the pairing is the point.
 *
 * **Seeing a whole canvas is always reachable.** The floor is a fraction of the
 * fit, so it is below the fit by construction, and `viewportMath.zoomRange` caps
 * the renderer's own threshold at the fit as well. Resize the window, rotate a
 * phone, open the viewer in a sidebar — the fit scale is recomputed from the live
 * viewport, so the floor moves with it and the home view never falls outside the
 * legal range. A floor expressed in absolute scale, or against the manifest's
 * dimensions alone, would fail exactly here.
 *
 * **Zooming out stops while there is still a picture.** The alternative is
 * `planScene`'s derived `minZoom` — the scale at which the median canvas reaches
 * `boxThreshold` — which is the point past which there is nothing left to draw:
 * on an ordinary manuscript a page about two dozen pixels across, still painted,
 * still correct, and indistinguishable from an empty viewer.
 *
 * Half is stated per axis — half the viewport's width, or half its height,
 * whichever is the *less* restrictive — and that is one number rather than two
 * because the fit has already taken the constraining axis. `zoomRange` carries
 * the arithmetic.
 *
 * The cost is the zoomed-out overview of a long manifest: at half the fit, a
 * continuous world shows about two folios across rather than the ten an eighth
 * would. Chosen deliberately — an overview of placeholder rectangles is not worth
 * a floor that reads as a broken viewer.
 *
 * A fixed number in this phase. An author-facing `minZoom` setting is the
 * intended home for it, and this is the default it will supply.
 */
export const MIN_ZOOM_FRACTION = 1 / 2;

/**
 * Time constant, in seconds, for **discrete and programmatic** motion:
 * double-tap zoom, toolbar zoom, fit, canvas navigation.
 *
 * Longer than `WHEEL_TIME_CONSTANT`, because these fill a genuine jump between
 * two states the user asked for rather than smoothing a stream of small steps.
 * It is the previous renderer's `springStiffness: 7.0` expressed as the
 * equivalent 1/e time — the motion the current viewer already has.
 *
 * Continuous input (drag, pinch) uses **no** time constant at all: it is
 * applied directly.
 */
export const ANIMATION_TIME_CONSTANT = 1 / 7;

/**
 * Zoom factor for one double-click / double-tap. Carried forward from the
 * previous renderer's `zoomPerClick: 2.0`.
 *
 * Single click stays unbound (`clickToZoom: false` there): it is reserved for
 * annotation selection.
 */
export const DOUBLE_TAP_ZOOM_FACTOR = 2;

/**
 * Zoom factor for one **toolbar / API** zoom step (`ViewerState.zoomIn` and
 * `zoomOut`), and the default behind `ViewerConfig.renderer.zoomPerClick`.
 *
 * One factor in both directions, so a zoom-in followed by a zoom-out returns
 * to where it started: the previous renderer's toolbar zoomed in by 1.2 and out
 * by 0.8, which are not each other's inverse.
 *
 * Equal to {@link KEY_ZOOM_FACTOR} — a tap and a `+` press are the same
 * request — and smaller than {@link DOUBLE_TAP_ZOOM_FACTOR} because a button is
 * easy to press repeatedly. Covering real distance is a HOLD's job
 * ({@link ZOOM_PER_SECOND}), which is why this is not larger still.
 */
export const ZOOM_PER_CLICK = 1.5;

/**
 * Rate of a **held** zoom control, in doublings per second.
 *
 * A rate rather than a repeated step, for the reason {@link KEY_PAN_SPEED} is
 * one: the frame loop integrates it, so how far a hold travels is a function of
 * how long it was held and of nothing else. Applied exponentially
 * (`scale *= exp(rate * ln2 * elapsed)`), which is what makes the motion read as
 * even from the zoom floor to the ceiling instead of crawling at one end and
 * lurching at the other — the same reason {@link ANIMATION_TIME_CONSTANT}'s
 * easing interpolates scale in log space.
 *
 * At 1.75 a hold covers a fit to the {@link MAX_ZOOM_FACTOR} ceiling in about
 * 1.7s, which reads as deliberate rather than twitchy.
 */
export const ZOOM_PER_SECOND = 1.75;

/**
 * Time constant, in seconds, of the friction that decays flick momentum. About
 * a third of a second to fall to 1/e, which reads as sliding to a stop rather
 * than as either a hard cut or a drift.
 */
export const MOMENTUM_TIME_CONSTANT = 0.325;

/** Speed, in screen px/s, below which momentum stops rather than crawls. */
export const MOMENTUM_MIN_SPEED = 8;

/** Screen px a press may travel and still count as a tap. */
export const TAP_SLOP = 6;

/** Longest gap between two taps that still reads as a double tap, in ms. */
export const DOUBLE_TAP_MS = 320;

/** How far apart two taps may be and still pair, in screen px. */
export const DOUBLE_TAP_SLOP = 24;

/**
 * How far back release velocity is measured, in ms — a few frames, so a flick
 * reflects how the finger was actually moving as it left rather than the whole
 * drag's average.
 */
export const VELOCITY_WINDOW_MS = 90;

/** Speed, in screen px/s, below which a release carries no momentum at all. */
export const MIN_FLICK_SPEED = 120;

/**
 * Shortest pointer trail, in ms, that carries usable timing — one frame.
 *
 * A gesture whose samples all land inside a single task (coalesced moves
 * delivered together, or a synthesized sequence) says nothing about speed; see
 * `gestureArbiter.GestureConfig.minVelocitySpanMs`.
 */
export const MIN_VELOCITY_SPAN_MS = 16;

/**
 * Steady speed of a held arrow key, in screen px/s.
 *
 * A speed, not a step: a held key drives a velocity, so this is how fast the
 * view travels for as long as the key is down, independent of the OS key-repeat
 * rate.
 */
export const KEY_PAN_SPEED = 700;

/** How much further Shift+arrow travels, as a multiple of `KEY_PAN_SPEED`. */
export const KEY_PAN_SHIFT_FACTOR = 3;

/**
 * Screen px one arrow key **press** moves the view under
 * `prefers-reduced-motion: reduce`, where held-key panning becomes instant
 * stepping and there is no velocity to speak of.
 *
 * Per deliberate press, NOT per key-down: OS key repeat fires at roughly 30 Hz,
 * so a step per repeat would travel about 4800 px/s — seven times the
 * `KEY_PAN_SPEED` glide the reduced-motion user opted out of, which inverts
 * WCAG 2.3.3. `CanvasHost.handleKeyDown` drops repeats on this path; the size
 * here is one comfortable nudge (roughly a quarter-second of `KEY_PAN_SPEED`),
 * not a rate.
 */
export const KEY_PAN_STEP = 160;

/**
 * Zoom factor for one `+`/`-` press.
 *
 * Smaller than `DOUBLE_TAP_ZOOM_FACTOR`: a key is easy to press repeatedly (and
 * repeats on its own when held), so a finer step gives keyboard users the
 * control a pointer gets from the wheel.
 */
export const KEY_ZOOM_FACTOR = 1.5;

/**
 * Fraction of the smaller of the world and viewport extents that must stay
 * visible on each axis. See `viewportMath.constrainCentre`: this is what stops
 * a drag or a flick putting the image off screen with no way back.
 */
export const VISIBILITY_RATIO = 0.5;
