import { cx, h, icon, list, show, uiButton } from '../dom.js';
import { computed, getCtx, signal, TrackedSet } from '../reactive.js';
import { getMessages } from '../state/i18n.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { getCanvasLabel } from '../utils/canvasLabels.js';
import { findCanvasIndexById } from '../utils/iiifIds.js';
import { formatMediaTime } from '../utils/iiifTime.js';
import type { StructureNode } from '../utils/structures.js';

const anyTimed = (ns: StructureNode[]): boolean =>
    ns.some(
        (n) => n.canvasTimes.some((t) => t !== null) || anyTimed(n.children),
    );

const fmtSpan = (n: StructureNode): string | null => {
    const t = n.canvasTimes.find((e) => e !== null);
    if (!t) return null;
    const s = formatMediaTime(t.seconds, t.endSeconds);
    return t.endSeconds === undefined || t.endSeconds <= t.seconds
        ? s
        : `${s} – ${formatMediaTime(t.endSeconds)}`;
};

export function StructuresPanel(): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const m = getMessages();

    const structs = () => vs.nonSequenceStructures;
    const autoExp = computed(() => {
        const s = structs();
        return s.length === 1 && s[0].children.length > 0 ? s[0].id : null;
    });
    const timed = computed(() => anyTimed(structs()));
    const expIds = new TrackedSet<string>();
    const selId = signal<string | null>(null);
    const selPart = signal<string | null>(null);

    const goTarget = (n: StructureNode, i: number) => {
        selId.set(n.id);
        selPart.set(`${n.id}#${i}`);
        vs.setCanvas(n.canvasIds[i], n.canvasTimes[i], n.canvasRegions[i]);
    };

    const renderTree = (nsFn: () => StructureNode[]): Node =>
        list(
            nsFn,
            (n) => n.id,
            (gn) => {
                const exp = () => {
                    const id = gn().id;
                    return autoExp.get() === id || expIds.has(id);
                };
                const parts = computed(() => {
                    const n = gn();
                    const cs = vs.canvases;
                    const out: { k: string; i: number; l: string }[] = [];
                    n.canvasIds.forEach((cid, i) => {
                        if (!n.canvasRegions[i]) return;
                        const ci = findCanvasIndexById(cs, cid);
                        out.push({
                            k: `${n.id}#${i}`,
                            i,
                            l: `${out.length + 1}. ${ci >= 0 ? getCanvasLabel(cs[ci], ci, vs.activeLocale) : ''}`.trim(),
                        });
                    });
                    return out;
                });
                const hasKids = () =>
                    gn().children.length > 0 || parts.get().length > 0;
                const act = () =>
                    timed.get()
                        ? gn().id === selId.get()
                        : !!(
                              vs.canvasId &&
                              gn().canvasIds.includes(vs.canvasId)
                          );
                const span = computed(() => fmtSpan(gn()));

                return h(
                    'div',
                    null,
                    h(
                        'div',
                        {
                            class: () => cx('row', act() && 'active'),
                            style: () =>
                                `padding-left:${gn().depth * 16 + 8}px`,
                        },
                        show(
                            hasKids,
                            () =>
                                uiButton(
                                    {
                                        size: 'xs',
                                        ghost: true,
                                        circle: true,
                                        onclick: () => {
                                            const id = gn().id;
                                            if (!expIds.delete(id))
                                                expIds.add(id);
                                        },
                                        'aria-label': () =>
                                            exp() ? 'Collapse' : 'Expand',
                                    },
                                    h(
                                        'span',
                                        {
                                            class: 'caret',
                                            style: () =>
                                                `transform:rotate(${exp() ? 90 : 0}deg)`,
                                        },
                                        icon('CaretRight', { size: 14 }),
                                    ),
                                ),
                            () => h('span', 'spacer'),
                        ),
                        h(
                            'button',
                            {
                                class: () => cx('label-btn', act() && 'active'),
                                onclick: () => {
                                    const n = gn();
                                    selId.set(n.id);
                                    selPart.set(null);
                                    if (n.canvasIds.length) {
                                        expIds.add(n.id);
                                        goTarget(n, 0);
                                    }
                                },
                                title: () => gn().label,
                            },
                            () => gn().label || gn().id,
                        ),
                        show(
                            () => span.get(),
                            (s) => h('span', 'span', s),
                        ),
                    ),
                    show(
                        () => hasKids() && exp(),
                        () => [
                            list(
                                () => parts.get(),
                                (p) => p.k,
                                (gp) => {
                                    const pa = () => selPart.get() === gp().k;
                                    return h(
                                        'div',
                                        {
                                            class: () =>
                                                cx(
                                                    'row part',
                                                    pa() && 'active',
                                                ),
                                            style: () =>
                                                `padding-left:${(gn().depth + 1) * 16 + 8}px`,
                                        },
                                        h('span', 'spacer'),
                                        h(
                                            'button',
                                            {
                                                class: () =>
                                                    cx(
                                                        'label-btn',
                                                        pa() && 'active',
                                                    ),
                                                onclick: () =>
                                                    goTarget(gn(), gp().i),
                                                title: () => gp().l,
                                            },
                                            () => gp().l,
                                        ),
                                    );
                                },
                            ),
                            renderTree(() => gn().children),
                        ],
                    ),
                );
            },
        );

    return show(
        () => vs.showStructuresPanel,
        () =>
            h(
                'div',
                {
                    'data-panel-id': 'structures',
                    class: 'tri-panel stp',
                    role: 'dialog',
                    'aria-label': () => m.structures_title(),
                },
                show(
                    () => structs().length > 0,
                    () => h('div', 'tree', renderTree(structs)),
                    () =>
                        h(
                            'div',
                            'empty',
                            h('p', 'empty-text', () => m.structures_empty()),
                        ),
                ),
            ),
    );
}
