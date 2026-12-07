import { cx, h, icon, list, show } from '../dom.js';
import { computed, getCtx } from '../reactive.js';
import { getMessages } from '../state/i18n.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { sortCollectionItems } from '../utils/collections.js';

const fmtDate = (v: string) => {
    try {
        return new Intl.DateTimeFormat(undefined, {
            dateStyle: 'medium',
        }).format(new Date(v));
    } catch {
        return v;
    }
};

export function CollectionPanel(): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const m = getMessages();
    const items = computed(() => sortCollectionItems(vs.collectionItems));

    return show(
        () => vs.showCollectionPanel,
        () =>
            h(
                'div',
                {
                    'data-panel-id': 'collection',
                    class: 'tri-panel cp',
                    role: 'dialog',
                    'aria-label': () => m.collection_title(),
                },
                show(
                    () => vs.collectionLabel || vs.collectionThumbnail,
                    () =>
                        h(
                            'div',
                            'panel-header-embedded tri-panel-bar',
                            h(
                                'div',
                                'embedded-row',
                                show(
                                    () => vs.collectionThumbnail,
                                    (src) =>
                                        h('img', {
                                            src,
                                            alt: '',
                                            class: 'thumb-lg',
                                        }),
                                    () =>
                                        icon('Folder', {
                                            size: 22,
                                            weight: 'bold',
                                            class: 'icon-lead',
                                        }),
                                ),
                                h(
                                    'div',
                                    'embedded-label',
                                    () =>
                                        vs.collectionLabel ||
                                        m.collection_title(),
                                ),
                            ),
                        ),
                ),
                h(
                    'div',
                    'count-bar tri-panel-bar',
                    h('div', 'count-text', () =>
                        m.collection_items_count({ count: items.get().length }),
                    ),
                ),
                h(
                    'div',
                    'items',
                    show(
                        () => items.get().length > 0,
                        () =>
                            list(
                                () => items.get(),
                                (it) => it.id,
                                (gi, gx) => {
                                    const act = () => gi().id === vs.manifestId;
                                    const isCol = () =>
                                        gi().type === 'Collection';
                                    return h(
                                        'button',
                                        {
                                            class: () =>
                                                cx(
                                                    'item tri-panel-row',
                                                    act() && 'active',
                                                ),
                                            disabled: isCol,
                                            title: () =>
                                                isCol()
                                                    ? 'Nested collections not yet supported'
                                                    : gi().label,
                                            onclick: () => {
                                                const it = gi();
                                                if (it.type === 'Manifest')
                                                    void vs.loadCollectionManifest(
                                                        it.id,
                                                    );
                                            },
                                        },
                                        show(
                                            () => gi().thumbnail,
                                            (src) =>
                                                h('img', {
                                                    src,
                                                    alt: '',
                                                    class: 'item-thumb',
                                                    loading: 'lazy',
                                                }),
                                        ),
                                        h(
                                            'div',
                                            'item-content',
                                            h(
                                                'div',
                                                'item-title-row',
                                                show(isCol, () =>
                                                    icon('Folder', {
                                                        size: 14,
                                                        class: 'icon-collection',
                                                    }),
                                                ),
                                                h(
                                                    'span',
                                                    {
                                                        class: () =>
                                                            cx(
                                                                'item-title',
                                                                act() &&
                                                                    'active',
                                                            ),
                                                    },
                                                    () =>
                                                        gi().label ||
                                                        `Item ${gx() + 1}`,
                                                ),
                                            ),
                                            show(
                                                isCol,
                                                () =>
                                                    h(
                                                        'span',
                                                        'item-meta-collection',
                                                        () =>
                                                            m.collection_type_collection(),
                                                    ),
                                                () =>
                                                    show(
                                                        () => gi().navDate,
                                                        (d) =>
                                                            h(
                                                                'span',
                                                                'item-meta-date',
                                                                () =>
                                                                    fmtDate(
                                                                        d(),
                                                                    ),
                                                            ),
                                                    ),
                                            ),
                                        ),
                                    );
                                },
                            ),
                        () =>
                            h('div', 'tri-panel-empty', () =>
                                m.collection_empty(),
                            ),
                    ),
                ),
            ),
    );
}
