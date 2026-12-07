import {
    attachAction,
    cx,
    h,
    icon,
    list,
    pluginIcon,
    show,
    uiButton,
    uiRange,
} from '../dom.js';
import { computed, effect, signal, syncEffect, untrack } from '../reactive.js';
import type {
    RegisteredTransportChrome,
    TransportChromeView,
} from '../state/transportChrome.js';
import type { IconDescriptor } from '../types/plugin.js';
import { dismissible } from '../utils/dismissible.js';
import { nextRovingIndex } from '../utils/roving.js';

const clamp = (f: number) => Math.min(Math.max(f, 0), 1);

export function Transport(opts: {
    chrome: () => RegisteredTransportChrome;
    openDown: () => boolean;
    onElement: (el: HTMLDivElement | null) => void;
    listOpen: () => boolean;
    onListOpen: (open: boolean) => void;
    keyframes: () => readonly {
        seconds: number;
        src: string;
        label: string;
    }[];
}): Node {
    const view = signal<TransportChromeView>(
        untrack(() => opts.chrome().view()),
    );
    effect(() => {
        const reg = opts.chrome();
        const read = () => view.set(untrack(() => reg.view()));
        read();
        return reg.subscribe(read);
    });

    const hoverAt = signal<number | null>(null);
    const focused = signal(false);
    const tracksBtn = signal<HTMLButtonElement | null>(null);
    let radios: (HTMLButtonElement | null)[] = [];

    const down = opts.openDown;
    const tipPlace = () => (down() ? 'place-bottom' : 'place-top');
    const getKf = opts.keyframes;
    const port = () => opts.chrome().port;

    const frameAt = (at: number) => {
        const dur = view.get().duration;
        if (!dur) return null;
        const sec = at * dur;
        let found: { seconds: number; src: string; label: string } | null =
            null;
        for (const f of getKf()) {
            if (f.seconds > sec) break;
            found = f;
        }
        return found;
    };

    const preview = computed(() => {
        const v = view.get();
        const at = hoverAt.get() ?? (focused.get() ? v.fraction : null);
        if (at === null) return null;
        const f = frameAt(at);
        return f && { ...f, at };
    });

    const choices = computed(() => {
        const v = view.get();
        return [
            { id: null as string | null, label: v.labels.tracksOff },
            ...v.tracks,
        ];
    });

    let openedFor: string | null = null;
    effect(() => {
        const tracks = view.get().tracks;
        const tk = tracks.map((t) => t.id).join('\n');
        if (tk === openedFor) return;
        const lost =
            openedFor &&
            openedFor
                .split('\n')
                .some((id) => !tracks.some((t) => t.id === id));
        openedFor = tk;
        if (opts.listOpen() && lost) opts.onListOpen(false);
    });

    const onKey = (e: KeyboardEvent) => {
        const v = view.peek();
        if (!v.duration) return;
        const map: Record<string, number> = {
            ArrowRight: v.stepSmall,
            ArrowUp: v.stepSmall,
            ArrowLeft: -v.stepSmall,
            ArrowDown: -v.stepSmall,
            PageUp: v.stepLarge,
            PageDown: -v.stepLarge,
        };
        if (e.key in map)
            port().seek(clamp((v.currentTime + map[e.key]) / v.duration));
        else if (e.key === 'Home') port().seek(0);
        else if (e.key === 'End') port().seek(1);
        else return;
        e.preventDefault();
    };

    const onDown = (e: PointerEvent) => {
        if (!view.peek().duration || e.button !== 0 || !e.isPrimary) return;
        const track = e.currentTarget as HTMLElement;
        const p = port();
        const seekTo = (x: number) => {
            const b = track.getBoundingClientRect();
            if (b.width > 0) p.seek(clamp((x - b.left) / b.width));
        };
        track.setPointerCapture(e.pointerId);
        seekTo(e.clientX);
        e.preventDefault();
        track.focus();
        const pid = e.pointerId;
        const move = (m: PointerEvent) => {
            if (m.pointerId === pid) seekTo(m.clientX);
        };
        const up = (end: PointerEvent) => {
            if (end.pointerId !== pid) return;
            track.removeEventListener('pointermove', move);
            track.removeEventListener('pointerup', up);
            track.removeEventListener('pointercancel', up);
        };
        track.addEventListener('pointermove', move);
        track.addEventListener('pointerup', up);
        track.addEventListener('pointercancel', up);
    };

    const btn = (
        ic: () => IconDescriptor,
        tid: string,
        lbl: () => string,
        pressed: (() => boolean) | undefined,
        onclick: () => void,
    ) =>
        uiButton(
            {
                size: 'sm',
                square: true,
                ghost: true,
                class: () => `tooltip ${tipPlace()}`,
                'data-testid': tid,
                'data-tip': lbl,
                'aria-pressed': pressed ? () => String(pressed()) : undefined,
                'aria-label': lbl,
                onclick,
            },
            pluginIcon(ic, { size: 18 }),
        );

    return show(
        () => view.get().present,
        () => {
            const el = h(
                'div',
                {
                    class: 'transport',
                    'data-testid': 'transport',
                    role: 'group',
                    'aria-label': () => view.get().labels.transport,
                },
                btn(
                    () =>
                        view.get().paused
                            ? opts.chrome().icons.play
                            : opts.chrome().icons.pause,
                    'transport-play',
                    () => {
                        const v = view.get();
                        return v.paused ? v.labels.play : v.labels.pause;
                    },
                    undefined,
                    () => port().toggle(),
                ),
                h(
                    'span',
                    {
                        class: 'time',
                        'data-testid': 'transport-elapsed',
                        'aria-hidden': 'true',
                    },
                    () => view.get().elapsedText,
                ),
                h(
                    'div',
                    {
                        class: 'scrubber',
                        'data-testid': 'transport-scrubber',
                        role: 'slider',
                        tabIndex: 0,
                        'aria-label': () => view.get().labels.seek,
                        'aria-orientation': 'horizontal',
                        'aria-valuemin': '0',
                        'aria-valuemax': () => String(view.get().duration ?? 0),
                        'aria-valuenow': () => {
                            const v = view.get();
                            return String(
                                Math.min(v.currentTime, v.duration ?? 0),
                            );
                        },
                        'aria-valuetext': () => {
                            const v = view.get();
                            const l = frameAt(v.fraction)?.label;
                            return l
                                ? `${v.positionText}, ${l}`
                                : v.positionText;
                        },
                        onkeydown: onKey,
                        onpointerdown: onDown,
                        onpointermove: (e: PointerEvent) => {
                            if (!getKf().length) return;
                            const b = (
                                e.currentTarget as HTMLElement
                            ).getBoundingClientRect();
                            hoverAt.set(
                                b.width > 0
                                    ? clamp((e.clientX - b.left) / b.width)
                                    : null,
                            );
                        },
                        onpointerleave: () => hoverAt.set(null),
                        onfocus: () => focused.set(true),
                        onblur: () => focused.set(false),
                    },
                    h(
                        'div',
                        'track',
                        show(
                            () => view.get().strip,
                            (s) =>
                                h('div', {
                                    class: 'fill strip',
                                    'data-testid': 'transport-strip',
                                    'aria-hidden': 'true',
                                    ref: (el: HTMLElement) =>
                                        syncEffect(() =>
                                            el.style.setProperty(
                                                'background-image',
                                                `url("${s().replace(/["\\]/g, '\\$&')}")`,
                                            ),
                                        ),
                                }),
                        ),
                        list(
                            () => view.get().buffered,
                            (s) => s.start,
                            (gs) =>
                                h('div', {
                                    class: 'fill buffered',
                                    style: () => {
                                        const s = gs();
                                        return `left:${s.start * 100}%;width:${(s.end - s.start) * 100}%`;
                                    },
                                }),
                        ),
                        h('div', {
                            class: 'fill played',
                            style: () => `width:${view.get().fraction * 100}%`,
                        }),
                        list(
                            () => {
                                const d = view.get().duration;
                                return d
                                    ? getKf().map((f) => f.seconds / d)
                                    : [];
                            },
                            (at, i) => `${at}:${i}`,
                            (ga) =>
                                h('div', {
                                    class: 'fill tick',
                                    style: () => `left:${ga() * 100}%`,
                                }),
                        ),
                        list(
                            () => view.get().marks ?? [],
                            (_m, i) => i,
                            (gm) =>
                                h('div', {
                                    class: 'fill mark',
                                    'data-testid': 'transport-mark',
                                    'aria-hidden': 'true',
                                    style: () => {
                                        const mk = gm();
                                        return `left:${mk.start * 100}%;width:${((mk.end ?? mk.start) - mk.start) * 100}%`;
                                    },
                                }),
                        ),
                        h('div', {
                            class: 'thumb',
                            style: () => `left:${view.get().fraction * 100}%`,
                        }),
                        show(
                            () => preview.get(),
                            (gp) =>
                                h(
                                    'div',
                                    {
                                        class: 'preview',
                                        'aria-hidden': 'true',
                                        style: () => `left:${gp().at * 100}%`,
                                    },
                                    h('img', { src: () => gp().src, alt: '' }),
                                    h(
                                        'span',
                                        'preview-label',
                                        () => gp().label,
                                    ),
                                ),
                        ),
                    ),
                ),
                h(
                    'span',
                    {
                        class: 'time',
                        'data-testid': 'transport-duration',
                        'aria-hidden': 'true',
                    },
                    () => view.get().durationText,
                ),
                btn(
                    () =>
                        view.get().muted
                            ? opts.chrome().icons.mute
                            : opts.chrome().icons.unmute,
                    'transport-mute',
                    () => {
                        const v = view.get();
                        return v.muted ? v.labels.unmute : v.labels.mute;
                    },
                    () => view.get().muted,
                    () => port().setMuted(!view.peek().muted),
                ),
                show(
                    () => view.get().volumeSettable,
                    () =>
                        uiRange({
                            class: 'volume',
                            size: 'xs',
                            min: 0,
                            max: 1,
                            step: 0.05,
                            'data-testid': 'transport-volume',
                            'aria-label': () => view.get().labels.volume,
                            value: () => {
                                const v = view.get();
                                return v.muted ? 0 : v.volume;
                            },
                            onInput: (val) => port().setVolume(val),
                        }),
                ),
                show(
                    () => view.get().tracks.length > 0,
                    () =>
                        h(
                            'div',
                            'tracks',
                            uiButton(
                                {
                                    size: 'sm',
                                    square: true,
                                    class: () =>
                                        cx(
                                            'tooltip',
                                            tipPlace(),
                                            view.get().activeTrack === null &&
                                                'ghost',
                                        ),
                                    variant: () =>
                                        view.get().activeTrack !== null
                                            ? 'primary'
                                            : 'default',
                                    'data-testid': 'transport-tracks',
                                    'data-tip': () => view.get().labels.tracks,
                                    'aria-pressed': () =>
                                        String(view.get().activeTrack !== null),
                                    'aria-expanded': () =>
                                        view.get().tracks.length > 1
                                            ? String(opts.listOpen())
                                            : undefined,
                                    'aria-label': () =>
                                        view.get().labels.tracks,
                                    onclick: () => {
                                        const v = view.peek();
                                        if (v.tracks.length <= 1) {
                                            port().setTrack(
                                                v.activeTrack !== null
                                                    ? null
                                                    : v.tracks[0].id,
                                            );
                                            return;
                                        }
                                        const opening = !opts.listOpen();
                                        opts.onListOpen(opening);
                                        if (opening) {
                                            const idx = choices
                                                .peek()
                                                .findIndex(
                                                    (c) =>
                                                        c.id === v.activeTrack,
                                                );
                                            requestAnimationFrame(() =>
                                                radios[idx]?.focus(),
                                            );
                                        }
                                    },
                                    ref: (b: HTMLButtonElement) =>
                                        tracksBtn.set(b),
                                },
                                pluginIcon(() => opts.chrome().icons.tracks, {
                                    size: 18,
                                }),
                            ),
                            show(opts.listOpen, () => {
                                radios = [];
                                const menu = h(
                                    'div',
                                    {
                                        class: () =>
                                            cx(
                                                'tri-menu tri-menu-surface track-list',
                                                down() && 'down',
                                            ),
                                        'data-testid': 'transport-track-list',
                                        role: 'radiogroup',
                                        'aria-label': () =>
                                            view.get().labels.tracks,
                                        tabIndex: -1,
                                        onkeydown: (e: KeyboardEvent) => {
                                            const live = radios.filter(
                                                (r): r is HTMLButtonElement =>
                                                    !!r,
                                            );
                                            const root = (
                                                e.currentTarget as HTMLElement
                                            ).getRootNode() as
                                                | Document
                                                | ShadowRoot;
                                            const next = nextRovingIndex(
                                                e.key,
                                                live.indexOf(
                                                    root.activeElement as HTMLButtonElement,
                                                ),
                                                live.length,
                                                { horizontal: true },
                                            );
                                            if (next < 0) return;
                                            e.preventDefault();
                                            live[next]?.focus();
                                            port().setTrack(
                                                choices.peek()[next]?.id ??
                                                    null,
                                            );
                                        },
                                    },
                                    list(
                                        () => choices.get(),
                                        (_c, i) => i,
                                        (gc, gi) => {
                                            const chk = () =>
                                                gc().id ===
                                                view.get().activeTrack;
                                            return h(
                                                'button',
                                                {
                                                    type: 'button',
                                                    role: 'radio',
                                                    class: 'tri-menu-item',
                                                    'aria-checked': () =>
                                                        String(chk()),
                                                    tabIndex: () =>
                                                        chk() ? 0 : -1,
                                                    onclick: () =>
                                                        port().setTrack(
                                                            gc().id,
                                                        ),
                                                    ref: (
                                                        b: HTMLButtonElement,
                                                    ) => {
                                                        radios[gi()] = b;
                                                    },
                                                },
                                                h(
                                                    'span',
                                                    null,
                                                    () => gc().label,
                                                ),
                                                show(chk, () =>
                                                    icon('Check', {
                                                        size: 16,
                                                    }),
                                                ),
                                            );
                                        },
                                    ),
                                );
                                attachAction(menu, dismissible, () => ({
                                    onDismiss: () => opts.onListOpen(false),
                                    invoker: tracksBtn.get(),
                                    within: [tracksBtn.get()],
                                    focusOnMount: false,
                                }));
                                return menu;
                            }),
                        ),
                ),
                show(
                    () => view.get().transcript,
                    () =>
                        btn(
                            () => opts.chrome().icons.transcript,
                            'transport-transcript',
                            () => view.get().labels.transcript,
                            () => view.get().transcriptOpen,
                            () =>
                                port().setTranscript(
                                    !view.peek().transcriptOpen,
                                ),
                        ),
                ),
            );
            effect(() => {
                opts.onElement(el);
                return () => opts.onElement(null);
            });
            return el;
        },
    );
}
