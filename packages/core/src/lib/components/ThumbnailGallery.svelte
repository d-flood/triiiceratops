<script lang="ts">
    import Icon from './Icon.svelte';
    import { getContext, untrack } from 'svelte';
    import type { IconName } from '../generated/icons';
    import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.svelte';
    import { getMessages } from '../state/i18n.svelte';
    import { getThumbnailSrc } from '../utils/getThumbnailSrc';
    import { getCanvasChoices } from '../utils/iiifParsing';
    import { isUnsupportedCanvasFor } from '../utils/paintingBodies';
    import { getCanvasLabel } from '../utils/canvasLabels';
    import { getCanvasId, getPagedCanvasGroups } from './viewerControls';
    import {
        GALLERY_EXPANDED_MOUNT_ALL,
        GALLERY_THUMB_VARS,
        getGalleryLayout,
        getGalleryScrollTarget,
        getGalleryThumbAspect,
        getGalleryThumbFrameHeight,
        getGalleryThumbItemHeight,
        getGalleryThumbItemWidth,
        getGalleryThumbSize,
        getGalleryWindow,
        type GalleryLayout,
    } from './galleryGeometry';

    // Canvases crossing the viewer boundary are raw IIIF Canvas JSON, v2 or v3
    // as the manifest authored it. Read them through the version-neutral
    // helpers — `getCanvasId`, `getCanvasLabel` — rather than by spelling.
    type ManifestCanvas = any;

    const viewerState = getContext<ViewerState>(VIEWER_STATE_KEY);
    const m = getMessages();
    let viewerLocale = $derived(viewerState.activeLocale);

    let contentElement: HTMLElement | null = $state(null);

    let canvases = $derived(viewerState.canvases as ManifestCanvas[]);

    type Thumb = {
        id: string;
        label: string;
        src: string;
        index: number;
        hasChoice: boolean;
        unsupported: boolean;
    };

    type ThumbInputs = {
        index: number;
        choice: string | undefined;
        locale: string;
        claimed: boolean;
    };

    // Plain memos, not state: an entry whose inputs are unchanged keeps its
    // identity, so the keyed each-block below leaves it alone.
    const thumbMemo = new WeakMap<
        ManifestCanvas,
        ThumbInputs & { thumb: Thumb }
    >();

    function thumbnailFor(canvas: ManifestCanvas, index: number): Thumb {
        const canvasId = getCanvasId(canvas) || `canvas-${index}`;
        const choice = viewerState.getSelectedChoice(canvasId);
        const claimed = viewerState.isCanvasClaimed(canvasId);
        const locale = viewerLocale;
        const memo = thumbMemo.get(canvas);
        if (
            memo &&
            memo.index === index &&
            memo.choice === choice &&
            memo.locale === locale &&
            memo.claimed === claimed
        ) {
            return memo.thumb;
        }

        const thumb: Thumb = {
            id: canvasId,
            // Reads the raw JSON directly — canvases have no getLabel()
            // accessor to fall back on.
            label: getCanvasLabel(canvas, index, locale),
            // Resolved over the reader's selected alternative, the same body
            // `unsupported` below is decided on.
            src: getThumbnailSrc(canvas, 200, choice),
            index,
            hasChoice: getCanvasChoices(canvas).length > 0,
            // The AV variant of the no-thumbnail treatment. A canvas core
            // cannot render has no image to fall back to and would
            // otherwise be indistinguishable from a folio whose thumbnail
            // is missing — the strip is where a reader tells a sound
            // recording from a broken page.
            //
            // A CLAIMED canvas is a plugin's, and the glyph is part of the
            // unsupported presentation the claim suppresses: the strip has
            // no business announcing unshowable content for a canvas
            // something is showing (CONTEXT.md **Canvas claim**).
            unsupported:
                isUnsupportedCanvasFor(viewerState, canvas) && !claimed,
        };
        thumbMemo.set(canvas, { thumb, index, choice, locale, claimed });
        return thumb;
    }

    let thumbnails = $derived(canvases.map(thumbnailFor));

    /**
     * The paged pairing of the whole manifest. Only meaningful in `paged` mode,
     * and only read there — the grouping, the click target, and the auto-scroll
     * target are the same pairs, so they are computed once.
     */
    let pagedGroups = $derived(
        getPagedCanvasGroups(canvases, viewerState.pagedOffset),
    );

    let pagedGroupByCanvas = $derived(
        new Map(
            pagedGroups.flatMap((group) =>
                group.entries.map((entry) => [entry.canvasId, group] as const),
            ),
        ),
    );

    /** The paged pair a canvas belongs to. */
    function groupOf(canvasId: string) {
        return pagedGroupByCanvas.get(canvasId);
    }

    function selectCanvas(canvasId: string) {
        if (viewerState.viewingMode === 'paged') {
            const first = groupOf(canvasId)?.entries[0]?.canvasId;
            if (first) viewerState.setCanvas(first);
        } else {
            viewerState.setCanvas(canvasId);
        }

        // The expanded gallery acts as a page picker: choosing a canvas returns
        // you to the image you just chose.
        if (viewerState.galleryExpanded) {
            viewerState.setGalleryExpanded(false);
        }
    }

    type DockEdge = 'top' | 'bottom' | 'left' | 'right';

    /**
     * The edge the gallery is docked to. An unchecked narrowing of the state
     * field: nothing validates what is written there, so a value outside the four
     * edges reaches this component as-is and falls through every branch below.
     */
    let dockSide = $derived(viewerState.dockSide as DockEdge);

    let expanded = $derived(viewerState.galleryExpanded);

    // A top/bottom dock is the one layout that runs as a single row; every other
    // view is the wrapped track. Expanded always wins, whatever the dock side:
    // the expanded gallery is a grid filling the column, never a strip across it.
    let isHorizontal = $derived(
        !expanded && (dockSide === 'top' || dockSide === 'bottom'),
    );

    let galleryExtent = $derived(viewerState.galleryExtent);

    /**
     * Which axis a thumbnail is fixed on — the one the gallery's position commits
     * to. A side dock commits to a width; everything else commits to a height.
     *
     * Read from `dockSide` rather than from `isHorizontal`, so it holds while
     * EXPANDED too: an overlay expanded out of a rail keeps the rail's width
     * constraint and so shows a thumbnail at exactly the size the rail did. This
     * is the one sizing decision the expanded view does not take from its own
     * layout. See `galleryGeometry`.
     */
    let constrainWidth = $derived(dockSide === 'left' || dockSide === 'right');

    /**
     * Height of every thumbnail button in the strip. Set explicitly rather than
     * left intrinsic so the row is literally the number the docked band was sized
     * from — the two are computed in separate components and only line up if the
     * strip states the one it was promised.
     */
    let thumbItemHeight = $derived(getGalleryThumbItemHeight(galleryExtent));

    /** Frame height when the constrained axis is the height. */
    let thumbFrameHeight = $derived(getGalleryThumbFrameHeight(galleryExtent));

    /**
     * Width of every thumbnail button in a vertical track. Stated outright rather
     * than left to fill its track, because the expanded overlay's track is far
     * wider than the rail's and a thumbnail has to be the same size in both.
     */
    let thumbItemWidth = $derived(getGalleryThumbItemWidth(galleryExtent));

    let isRTL = $derived(viewerState.viewingDirection === 'right-to-left');

    // The glyph points the way the gallery will travel: away from its dock edge
    // to expand, back toward it to collapse.
    const EXPAND_CARET = {
        top: 'CaretDown',
        bottom: 'CaretUp',
        left: 'CaretRight',
        right: 'CaretLeft',
    } as const;
    const COLLAPSE_CARET = {
        top: 'CaretUp',
        bottom: 'CaretDown',
        left: 'CaretLeft',
        right: 'CaretRight',
    } as const;
    const OPPOSITE_EDGE = {
        top: 'bottom',
        bottom: 'top',
        left: 'right',
        right: 'left',
    } as const;

    /**
     * Which of the gallery's own edges carries the caret: always the one facing
     * the canvas, in both states. A bottom-docked gallery's caret sits on its top
     * edge, and expanding carries that same edge (and the caret with it) up to the
     * top of the viewer — the control never jumps to the opposite side under the
     * user's cursor. Only the glyph flips, to keep pointing the way the gallery
     * will travel next.
     *
     * It stays inside the gallery's bounds rather than protruding as a tab,
     * because the canvas side of a bottom-docked strip is where the canvas nav
     * lives.
     */
    let caretEdge = $derived(OPPOSITE_EDGE[dockSide]);

    let toggleIcon = $derived<IconName>(
        expanded ? COLLAPSE_CARET[dockSide] : EXPAND_CARET[dockSide],
    );

    let toggleLabel = $derived(
        expanded ? m.collapse_gallery() : m.expand_gallery(),
    );

    /**
     * Which side of the tab its tooltip bubble opens on. Collapsed, that is
     * outward, over the canvas — empty space, and it leaves the thumbnails
     * readable. Expanded, the gallery IS the whole column, so outward would push
     * the bubble past the viewer edge; it opens inward over the grid instead.
     */
    let tooltipPlacement = $derived<'top' | 'bottom' | 'left' | 'right'>(
        expanded ? dockSide : OPPOSITE_EDGE[dockSide],
    );

    function toggleExpanded() {
        viewerState.toggleGalleryExpanded();
    }

    // Escape collapses the expanded gallery — the standard exit for anything
    // that takes over the viewer.
    $effect(() => {
        if (!expanded) return;
        const onKeydown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                viewerState.setGalleryExpanded(false);
            }
        };
        window.addEventListener('keydown', onKeydown);
        return () => window.removeEventListener('keydown', onKeydown);
    });

    // One entry per thumbnail button: a paged pair, or a single canvas. Every
    // viewing mode produces these, so the strip has one rendering path. `index`
    // is the first thumb's canvas index, so the nth pane's displayed number is
    // `index + 1 + n`.
    type ThumbnailGroup = {
        id: string;
        index: number;
        thumbs: Thumb[];
        hasChoice: boolean;
    };

    const groupMemo = new WeakMap<Thumb, ThumbnailGroup>();

    function groupFor(first: Thumb, second: Thumb | null): ThumbnailGroup {
        const memo = groupMemo.get(first);
        if (memo && memo.thumbs[1] === (second ?? undefined)) return memo;

        const thumbs = second ? [first, second] : [first];
        const group: ThumbnailGroup = {
            id: first.id,
            index: first.index,
            thumbs,
            hasChoice: thumbs.some((thumb) => thumb.hasChoice),
        };
        groupMemo.set(first, group);
        return group;
    }

    /**
     * The first and last canvas index of each thumbnail button. Outside paged
     * mode every canvas stands alone, and pairing is not merely unwanted but
     * wrong: `getPagedCanvasGroups` does not know the viewing mode and would
     * pair regardless.
     */
    let spans = $derived(
        viewerState.viewingMode === 'paged'
            ? pagedGroups.map((group) => [group.startIndex, group.endIndex])
            : canvases.map((_, index) => [index, index]),
    );

    const groupedThumbnails = $derived(
        spans.map(([first, last]) =>
            groupFor(thumbnails[first], last > first ? thumbnails[last] : null),
        ),
    );

    /** Canvas index → the index of the button showing it. */
    let buttonOfCanvas = $derived(
        spans.flatMap(([first, last], button) =>
            last > first ? [button, button] : [button],
        ),
    );

    // Taken from the canvases rather than the thumbnail entries, so a Choice or
    // locale change neither re-lays the track out nor scrolls it.
    let sizes = $derived(
        spans.map(([first, last]) =>
            getGalleryThumbSize(
                galleryExtent,
                canvases.slice(first, last + 1).map(getGalleryThumbAspect),
                constrainWidth,
            ),
        ),
    );

    let viewWidth = $state(0);
    let viewHeight = $state(0);
    let trackWidth = $state(0);
    let scrollLeft = $state(0);
    let scrollTop = $state(0);
    let focusIndex = $state(-1);

    let scrollPos = $derived(Math.abs(isHorizontal ? scrollLeft : scrollTop));

    let layout = $derived(
        getGalleryLayout(sizes, isHorizontal, isHorizontal ? 0 : trackWidth),
    );

    const OVERSCAN_PX = 200;

    let windowRange = $derived(
        expanded && sizes.length <= GALLERY_EXPANDED_MOUNT_ALL
            ? [0, sizes.length]
            : getGalleryWindow(
                  layout,
                  scrollPos - OVERSCAN_PX,
                  scrollPos +
                      (isHorizontal ? viewWidth : viewHeight) +
                      OVERSCAN_PX,
              ),
    );
    let windowStart = $derived(windowRange[0]);
    let windowEnd = $derived(windowRange[1]);

    /**
     * The buttons in the DOM, in order: those near the viewport, plus the
     * focused one and its neighbours wherever they are, so focus is never
     * dropped with its button and Tab always has somewhere to go.
     */
    let mounted = $derived.by(() => {
        const indexes: number[] = [];
        const add = (from: number, to: number) => {
            let i = Math.max(from, (indexes.at(-1) ?? -1) + 1);
            for (; i < Math.min(to, sizes.length); i++) indexes.push(i);
        };
        if (focusIndex >= 0 && focusIndex - 1 < windowStart) {
            add(focusIndex - 1, focusIndex + 2);
        }
        add(windowStart, windowEnd);
        if (focusIndex >= 0) add(focusIndex - 1, focusIndex + 2);
        return indexes;
    });

    // Kept while focus moves between thumbnails: clearing it in between would
    // unmount the thumbnail being focused.
    function onFocusOut(event: FocusEvent) {
        if (!contentElement?.contains(event.relatedTarget as Node)) {
            focusIndex = -1;
        }
    }

    // Reads no derived: a closing gallery still scrolls while it animates out.
    function onScroll() {
        if (!contentElement) return;
        scrollLeft = contentElement.scrollLeft;
        scrollTop = contentElement.scrollTop;
    }

    let laidOut: { spans: number[][]; layout: GalleryLayout } | null = null;

    // Holds an expanded gallery's first visible row in place when its rows
    // reflow to a new width or thumbnail size.
    $effect(() => {
        const next = { spans, layout };
        untrack(() => {
            const prev = laidOut;
            laidOut = next;
            if (!expanded || !contentElement || prev?.spans !== next.spans) {
                return;
            }
            const index = getGalleryWindow(
                prev.layout,
                scrollTop,
                scrollTop,
            )[0];
            if (index < next.layout.y.length) {
                contentElement.scrollTop =
                    next.layout.y[index] + scrollTop - prev.layout.y[index];
            }
        });
    });

    let hasTrackWidth = $derived(trackWidth > 0);

    // Auto-scroll active thumbnail into view
    $effect(() => {
        if (!contentElement || !viewerState.canvasId) return;
        // Tracks the canvas list so it re-runs once a manifest's canvases
        // arrive, but never the thumbnail entries: a recompute must not scroll.
        if (canvases.length === 0) return;
        // Rows wrap to the track's width, which a fresh mount has yet to measure.
        if (!isHorizontal && !hasTrackWidth) return;

        const index = buttonOfCanvas[viewerState.currentCanvasIndex];
        if (index === undefined) return;
        const scroller = contentElement;
        const horizontal = isHorizontal;
        // Nearest is right for a rail (minimal shuffling) but leaves the
        // active canvas pinned to an edge of a tall grid, so the expanded
        // view centers it instead; a strip always centers.
        const center = horizontal || expanded;

        untrack(() => {
            const target = getGalleryScrollTarget(
                horizontal ? layout.x[index] : layout.y[index],
                horizontal ? sizes[index].w : sizes[index].h,
                horizontal ? scroller.clientWidth : scroller.clientHeight,
                Math.abs(horizontal ? scroller.scrollLeft : scroller.scrollTop),
                center,
            );
            scroller.scrollTo(
                horizontal
                    ? {
                          left:
                              getComputedStyle(scroller).direction === 'rtl'
                                  ? -target
                                  : target,
                          behavior: 'smooth',
                      }
                    : { top: target, behavior: 'smooth' },
            );
        });
    });
</script>

<!--
    The no-thumbnail treatment, in its two variants.

    A canvas core cannot render never gets a fallback `<img src>` — the strip
    used to put the painting body's own id there, which for an audio canvas is
    an MP3 and renders as a broken image. The glyph says "sound or moving
    image", which is the one thing the reader needs the strip to tell them.

    Inline SVG rather than an `Icon`: the icon set is generated from a
    dependency at build time, and this is one path that must carry no
    dependency at all. Decorative — the button around it already carries the
    canvas's accessible name.
-->
{#snippet noThumbnail(unsupported: boolean)}
    <span class="thumb-placeholder">
        {#if unsupported}
            <svg
                class="thumb-av-glyph"
                data-testid="thumb-av-glyph"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                focusable="false"
            >
                <path
                    d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-2 5.5 6.5 4.5-6.5 4.5v-9Z"
                />
            </svg>
        {:else}
            ?
        {/if}
    </span>
{/snippet}

{#if viewerState.showThumbnailGallery}
    <div
        class={[
            'gallery-root',
            expanded && 'expanded',
            !expanded && 'docked',
            !expanded &&
                (dockSide === 'bottom' || dockSide === 'top') &&
                'dock-horizontal',
            !expanded &&
                (dockSide === 'left' || dockSide === 'right') &&
                'dock-vertical',
            // Spelled out rather than interpolated: Svelte prunes CSS it cannot
            // statically match, and `caret-${caretEdge}` is invisible to it.
            caretEdge === 'top' && 'caret-top',
            caretEdge === 'bottom' && 'caret-bottom',
            caretEdge === 'left' && 'caret-left',
            caretEdge === 'right' && 'caret-right',
            // Which axis a thumbnail is fixed on. Not tied to `dock-vertical`,
            // because it has to survive expanding: see `constrainWidth`.
            constrainWidth && 'constrain-width',
        ]}
        style="{GALLERY_THUMB_VARS}; --ui-thumb-h: {thumbFrameHeight}px;
        --ui-thumb-item-w: {thumbItemWidth}px;"
    >
        <!-- Expand/collapse caret, centered on the canvas-facing edge -->
        <span
            class="tooltip place-{tooltipPlacement} toggle-anchor"
            data-tip={toggleLabel}
        >
            <button
                class="expand-toggle toggle-edge"
                onclick={toggleExpanded}
                aria-label={toggleLabel}
                aria-expanded={expanded}
            >
                <Icon name={toggleIcon} size={12} />
            </button>
        </span>

        <div
            bind:this={contentElement}
            bind:clientWidth={viewWidth}
            bind:clientHeight={viewHeight}
            onscroll={onScroll}
            class={[
                'gallery-content',
                isHorizontal && 'content-horizontal',
                !isHorizontal && 'content-vertical',
            ]}
        >
            <div
                bind:clientWidth={trackWidth}
                onfocusout={onFocusOut}
                class={[
                    'gallery-track',
                    isHorizontal && 'track-horizontal',
                    !isHorizontal && 'track-vertical',
                ]}
                style="{isHorizontal ? 'width' : 'height'}: {layout.extent}px"
            >
                {#each mounted as i (groupedThumbnails[i].id)}
                    {@const thumbGroup = groupedThumbnails[i]}
                    {@const thumbs = thumbGroup.thumbs}
                    {@const isGroupSelected = thumbs.some(
                        (thumb) => thumb.id === viewerState.canvasId,
                    )}
                    <button
                        class={['thumb-item', isGroupSelected && 'selected']}
                        style:inset-inline-start="{layout.x[i]}px"
                        style:top={isHorizontal ? null : `${layout.y[i]}px`}
                        style:height={isHorizontal
                            ? `${thumbItemHeight}px`
                            : null}
                        onclick={() => selectCanvas(thumbGroup.id)}
                        onfocus={() => (focusIndex = i)}
                        data-id={thumbGroup.id}
                        aria-label="Select canvas {thumbs
                            .map((thumb) => thumb.label)
                            .join(' / ')}"
                    >
                        <div
                            class={[
                                'thumb-frame',
                                isRTL && 'frame-rtl',
                                thumbs.length > 1 && 'frame-paged',
                            ]}
                        >
                            {#each thumbs as thumb (thumb.id)}
                                <div
                                    class="thumb-pane"
                                    style:--ui-thumb-aspect={getGalleryThumbAspect(
                                        canvases[thumb.index],
                                    )}
                                >
                                    {#if thumb.src}
                                        <img
                                            src={thumb.src}
                                            alt={thumb.label}
                                            class="thumb-img"
                                            loading="lazy"
                                            draggable="false"
                                        />
                                    {:else}
                                        {@render noThumbnail(thumb.unsupported)}
                                    {/if}
                                </div>
                            {/each}
                        </div>
                        <div
                            class="thumb-label"
                            title={thumbs
                                .map(
                                    (thumb, pane) =>
                                        `${thumbGroup.index + 1 + pane}. ${thumb.label}`,
                                )
                                .join(' / ')}
                        >
                            <div
                                class={[
                                    'label-stack',
                                    thumbs.length > 1 && 'label-overlay',
                                ]}
                            >
                                <!-- The choice badge marks the SECOND line of a
                                     pair, or the only line of a single page —
                                     never the first of two, where it would
                                     collide with the second line overlaid on
                                     it. -->
                                {#each thumbs as thumb, pane (thumb.id)}
                                    {@const badge =
                                        thumbGroup.hasChoice &&
                                        (pane === 1 || thumbs.length === 1)}
                                    <div class="label-line">
                                        <span class="label-num"
                                            >{thumbGroup.index +
                                                1 +
                                                pane}.</span
                                        >{thumb.label}{#if badge}<span
                                                class="choice-badge"
                                                title="Has choices/layers"
                                                ><Icon
                                                    name="Stack"
                                                    size={12}
                                                    class="choice-icon"
                                                /></span
                                            >{/if}
                                    </div>
                                {/each}
                            </div>
                        </div>
                    </button>
                {/each}
            </div>
        </div>
    </div>
{/if}

<style>
    /* ===== Root: docked band/rail and expanded overlay ===== */
    .gallery-root {
        display: flex;
        user-select: none;
        background-color: var(--tri-gallery-bg);
        color: var(--tri-gallery-content);
        /* The expanded overlay's caret gutter is root padding, and the 100% sizing
           rules below mean the gallery's OUTER box. */
        box-sizing: border-box;
    }
    .gallery-root.docked {
        position: relative;
        z-index: 50;
        width: 100%;
        height: 100%;
        box-shadow: var(--ui-shadow-xl);
        border-color: var(--tri-surface-border);
        /* Named rather than `all`: `all` animated the root's padding too, which
           opened from zero on every dock change and shifted the whole strip while
           the transition caught up. Only the colours and shadow were ever meant to
           move. */
        transition-property: background-color, border-color, box-shadow;
        transition-timing-function: var(--ui-ease);
        transition-duration: 0.2s;
    }
    .gallery-root.dock-horizontal {
        flex-direction: row;
        border-top-width: 1px;
        border-top-style: solid;
    }
    .gallery-root.dock-vertical {
        flex-direction: column;
        border-left-width: 1px;
        border-left-style: solid;
        border-right-width: 1px;
        border-right-style: solid;
    }
    /* Expanded: the parent host (.gallery-expanded in TriiiceratopsViewer) owns
       the inset-0 positioning, exactly as the docked bands own the strip's size —
       the gallery just fills what it is given.

       It sets no padding, gap, or cell size of its own: those stay on the shared
       `.gallery-content` / `.gallery-track` rules, which is what keeps the
       expanded grid and the docked track from drifting apart. */
    .gallery-root.expanded {
        position: relative;
        flex-direction: column;
        width: 100%;
        height: 100%;
        overflow: hidden;
    }

    /* ===== Expand / collapse control =====
       `toggle-edge` is a small tab centred on whichever gallery edge faces the
       canvas (see `caretEdge`) — in a gutter of its own when expanded, over the
       middle thumbnail when docked (see the padding rules below).

       It is chrome, not gallery content, so it borrows the toolbar's button look
       verbatim — translucent toolbar fill over a blur, a hairline border, and the
       same `--tri-surface-border` hover. That treatment is what makes it read as a
       control rather than a stray mark, and it is doubly load-bearing docked, where
       what sits behind the tab is a thumbnail rather than the gallery's own fill.

       Each button sits inside a `.tooltip` span, and the WRAPPER is what gets
       positioned — the tooltip's bubble is a pseudo-element of that span, so it
       has to be the thing pinned to the edge. Hence `.toggle-anchor` carries the
       absolute positioning and the size, and the button just fills it.

       That `position: absolute` has to outrank `position: relative` from the
       shared tooltip layer, which the same span also carries. It does so on
       specificity rather than source order: every `.toggle-anchor` rule here is
       scoped and compound, `src/styles/tooltip.css` sets `.tooltip` as a bare
       global class. Keep them that way round. */
    .gallery-root .toggle-anchor {
        position: absolute;
        display: block;
        z-index: 60;
    }
    .expand-toggle {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
        padding: 0;
        cursor: pointer;
        color: var(--tri-toolbar-content);
        background-color: var(--ui-glass-bg);
        backdrop-filter: blur(8px);
        border-width: var(--tri-border);
        border-style: solid;
        border-color: var(--tri-surface-border);
        box-shadow: var(--ui-chrome-shadow, none);
        transition-property: color, background-color, border-color;
        transition-timing-function: var(--ui-ease);
        transition-duration: 0.15s;
    }
    .expand-toggle:hover,
    .expand-toggle:focus-visible {
        background-color: var(--tri-surface-border);
    }

    /* Only the EXPANDED overlay reserves the tab a gutter of its own, as root
       padding — never on `.gallery-content`, because padding on a scroll box
       scrolls away with its content and rows would pass back underneath the tab.
       The overlay is the whole viewer, so 24px of edge costs it nothing anyone
       notices.

       A DOCKED gallery reserves nothing: a strip is barely thicker than one
       thumbnail, so a 24px gutter there both fattened the band and pushed its
       thumbnails off-centre — the tab overlays the middle thumbnail instead
       (`z-index: 60` on `.toggle-anchor` puts it above the track), which leaves
       equal padding on either side of the row. `gallery.size` is spent entirely on
       the track and the thumbnail, with nothing set aside for the tab.

       `--ui-caret-tab` comes from `galleryGeometry` — the value is never restated
       here. */
    .gallery-root.expanded.caret-top {
        padding-top: var(--ui-caret-tab);
    }
    .gallery-root.expanded.caret-bottom {
        padding-bottom: var(--ui-caret-tab);
    }
    .gallery-root.expanded.caret-left {
        padding-left: var(--ui-caret-tab);
    }
    .gallery-root.expanded.caret-right {
        padding-right: var(--ui-caret-tab);
    }

    /* Narrow on its long axis, so it reads as a handle on the edge rather than a
       bar across it. Its short axis is the tab width above. */
    .caret-top > .toggle-anchor,
    .caret-bottom > .toggle-anchor {
        width: 1.75rem;
        height: var(--ui-caret-tab);
    }
    .caret-left > .toggle-anchor,
    .caret-right > .toggle-anchor {
        width: var(--ui-caret-tab);
        height: 1.75rem;
    }
    /* Flush against the canvas-facing edge, in the same idiom as the toolbar's
       open handle: the border touching that edge is dropped and those corners are
       square, so the tab reads as part of the edge rather than a chip floating
       beside it. Only the two inboard corners round, into the gallery.

       That rounding is `--tri-radius-buttons`, the same token every other button
       in the viewer takes its corners from — a theme that squares its buttons
       squares this tab too, and one that rounds them rounds it. */
    .caret-top > .toggle-anchor {
        top: 0;
        left: 50%;
        transform: translateX(-50%);
    }
    .caret-top .toggle-edge {
        border-top-width: 0;
        border-radius: 0 0 var(--tri-radius-buttons) var(--tri-radius-buttons);
    }
    .caret-bottom > .toggle-anchor {
        bottom: 0;
        left: 50%;
        transform: translateX(-50%);
    }
    .caret-bottom .toggle-edge {
        border-bottom-width: 0;
        border-radius: var(--tri-radius-buttons) var(--tri-radius-buttons) 0 0;
    }
    .caret-left > .toggle-anchor {
        left: 0;
        top: 50%;
        transform: translateY(-50%);
    }
    .caret-left .toggle-edge {
        border-left-width: 0;
        border-radius: 0 var(--tri-radius-buttons) var(--tri-radius-buttons) 0;
    }
    .caret-right > .toggle-anchor {
        right: 0;
        top: 50%;
        transform: translateY(-50%);
    }
    .caret-right .toggle-edge {
        border-right-width: 0;
        border-radius: var(--tri-radius-buttons) 0 0 var(--tri-radius-buttons);
    }

    /* An absolutely positioned child is offset from the padding box, so `right: 0`
       above lands the tab just INSIDE the docked gallery's own border, leaving a
       hairline of gallery between the tab and the edge the user sees. Pull it out
       by that border width so the tab sits ON the edge line and touches it.

       Applied only where a border actually exists to sit on — the strip's top
       (`.dock-horizontal`) and both of the rail's sides (`.dock-vertical`).
       Anywhere else the tab is already flush with the edge, and a negative offset
       would just overhang it: a top-docked strip carries no bottom border, and the
       expanded overlay has none at all (and clips its own overflow, so the offset
       would shave a pixel off the tab). */
    .gallery-root.dock-horizontal.caret-top > .toggle-anchor {
        top: calc(-1 * var(--tri-border));
    }
    .gallery-root.dock-vertical.caret-left > .toggle-anchor {
        left: calc(-1 * var(--tri-border));
    }
    .gallery-root.dock-vertical.caret-right > .toggle-anchor {
        right: calc(-1 * var(--tri-border));
    }

    /* ===== Content scroll area ===== */
    .gallery-content {
        flex: 1 1 0%;
        padding: var(--ui-gallery-pad, 0.25rem);
        background-color: var(--tri-gallery-bg);
    }
    .gallery-content.content-horizontal {
        overflow-x: auto;
        overflow-y: hidden;
        height: 100%;
        /* Ends the scroll range at the last thumbnail rather than past it. */
        padding-inline-end: 0;
    }
    .gallery-content.content-vertical {
        overflow-y: auto;
        overflow-x: hidden;
    }
    /* The rail is exactly one thumbnail wide, so on the platforms that give a
       scrollbar real width it comes out of the thumbnail. Ask for the thin one to
       keep that as small as possible. */
    .dock-vertical .gallery-content {
        scrollbar-width: thin;
    }

    /* Thumbnails sit at `getGalleryLayout`'s offsets, so only nearby ones exist. */
    .gallery-track {
        position: relative;
    }
    /* Centers the strip's buttons vertically: an absolutely placed child with no
       `top` sits where a lone flex item would. */
    .gallery-track.track-horizontal {
        display: flex;
        height: 100%;
        align-items: center;
    }

    /* ===== Thumbnail item (button) =====
       One rule set for every view: the strip and the grid differ only in how they
       are laid OUT (a flex row vs. fixed-width grid cells), never in what a
       thumbnail is. The paddings come from `galleryGeometry`, which is also what
       the docked band and rail are measured from. */
    .thumb-item {
        display: flex;
        flex-direction: column;
        gap: var(--ui-thumb-gap);
        padding: var(--ui-thumb-pad);
        border-radius: 0.25rem;
        text-align: left;
        position: absolute;
        transition-property: color, background-color, border-color;
        transition-timing-function: var(--ui-ease);
        transition-duration: 0.15s;
    }
    .thumb-item:hover {
        background-color: var(--tri-surface-border);
    }
    /* Width-constrained: every thumbnail button is exactly the width its gallery
       committed to (`getGalleryThumbItemWidth`). Stated in pixels rather than as
       `100%` because the expanded overlay's track is far wider than the rail's, and
       a percentage would let a thumbnail there grow past the size the rail shows the
       same canvas at. */
    .constrain-width .thumb-item {
        width: var(--ui-thumb-item-w);
    }
    .thumb-item.selected {
        background-color: color-mix(
            in oklab,
            var(--tri-color-primary) 5%,
            transparent
        );
        outline: 2px solid var(--tri-color-primary);
        outline-offset: -2px;
    }

    /* ===== Thumbnail frame (image container) =====
       Fixed on the axis the gallery committed to and free on the other, so a canvas
       renders at its own shape rather than being letterboxed into a slot: the frame
       is `--ui-thumb-h` tall and as wide as the image is at that height, or as wide
       as `--ui-thumb-item-w` leaves it and as tall as the image is at that width.
       Both come from `galleryGeometry`; which one applies is `.constrain-width`.

       Nothing here crops. `overflow: hidden` is for the label overlay riding up over
       the frame's bottom edge and for the border radius, not for the image. */
    .thumb-frame {
        height: var(--ui-thumb-h);
        background-color: var(--tri-surface-border);
        border-radius: 0.25rem;
        overflow: hidden;
        position: relative;
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: center;
        gap: var(--ui-thumb-pane-gap);
        width: auto;
    }
    .thumb-frame.frame-rtl {
        flex-direction: row-reverse;
    }
    /* The button already carries the committed width, so the frame just fills it and
       lets its height follow the image. A paged pair needs no special case: its two
       panes split that width between them and the pair comes out shorter than a
       single page rather than cropped in half. */
    .constrain-width .thumb-frame {
        width: 100%;
        height: auto;
    }

    /* ===== Pane (single image slot inside a frame) ===== */
    .thumb-pane {
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        height: 100%;
        width: auto;
    }
    /* `flex: 1` rather than a computed half-width: one pane takes the frame, two
       panes split it, and the gap between them is subtracted by flex itself.
       `min-width: 0` because a flex item will not shrink below its content
       otherwise, and the content here is an image that wants its natural width. */
    .constrain-width .thumb-pane {
        flex: 1 1 0;
        min-width: 0;
        height: auto;
    }

    /* ===== Thumbnail image =====
       Fills the frame on the constrained axis and takes its canvas's shape on the
       other. `object-fit: contain` rarely has anything to do once loaded — an image
       almost always shares its canvas's ratio — but it keeps a mid-load or
       mis-shaped image whole instead of stretched.

       `aspect-ratio` is the canvas's declared shape (`getGalleryThumbAspect`), with
       no `auto`: the track places every thumbnail from those numbers, so a loaded
       image's own ratio must not resize its box. It is load-bearing for lazy
       loading too: with one axis `auto` and no ratio, that axis computes to ZERO, a
       zero-area box never intersects the viewport, and Chrome never loads it. */
    .thumb-img,
    .thumb-placeholder {
        aspect-ratio: var(--ui-thumb-aspect);
    }
    .thumb-img {
        object-fit: contain;
        height: 100%;
        width: auto;
    }
    .constrain-width .thumb-img {
        width: 100%;
        height: auto;
    }

    /* `overflow: hidden` drops the glyph's minimum size, which would otherwise
       outgrow a small frame the layout already placed. */
    .thumb-placeholder {
        opacity: 0.2;
        text-align: center;
        font-size: 2.25rem;
        line-height: 2.5rem;
        height: 100%;
        width: auto;
        overflow: hidden;
    }
    .constrain-width .thumb-placeholder {
        width: 100%;
        height: auto;
    }

    /* Sized as a glyph rather than as a picture: the placeholder's box is the
       thumbnail's, and a `width: 100%` SVG in it would be a poster-sized play
       button. Roughly the cap height of the `?` it replaces, centred in the
       same box by the placeholder's own text centring. */
    .thumb-av-glyph {
        display: inline-block;
        vertical-align: middle;
        width: 1em;
        height: 1em;
    }

    /* ===== Thumbnail label =====
       The row reserves exactly ONE line's height in every view and viewing mode —
       that uniformity is what lets the docked band hold a single row whatever the
       viewing mode, since `gallery.size` fixes the band's height up front.

       The lines themselves are stacked upward from that row's bottom edge, so a
       paged pair's second canvas gets a line without asking for more room: it
       rides up over the bottom of the frame instead. `align-self` keeps the row
       full-width under a centred frame, and the absolute stack means the label
       never contributes to the item's own width — the frame alone decides that. */
    .thumb-label {
        font-size: 0.75rem;
        line-height: var(--ui-thumb-label-line);
        font-weight: 500;
        opacity: 0.7;
        position: relative;
        align-self: stretch;
        height: var(--ui-thumb-label-line);
    }
    .thumb-item:hover .thumb-label {
        opacity: 1;
    }
    .label-stack {
        position: absolute;
        bottom: 0;
        left: 0;
        right: 0;
    }
    /* Only a stack that outgrows its row overlaps the frame, and only that one
       needs to stay legible against an image. Borrows the expand tab's treatment
       — translucent toolbar fill over a blur — so the two read as the same chrome
       rather than two different ideas about overlaying a thumbnail. */
    .label-stack.label-overlay {
        padding: 0 0.125rem;
        border-radius: 0.25rem;
        background-color: var(--ui-glass-bg);
        backdrop-filter: blur(8px);
    }
    .label-line {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .label-num {
        font-weight: 700;
        margin-right: 0.25rem;
    }

    .choice-badge {
        margin-left: 0.25rem;
        display: inline-flex;
        align-items: center;
        vertical-align: middle;
    }
    .choice-badge :global(.choice-icon) {
        opacity: 0.7;
    }
</style>
