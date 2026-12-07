import { h, list, sanitizedHtml, show } from '../dom.js';
import { computed, getCtx } from '../reactive.js';
import { getMessages } from '../state/i18n.js';
import { VIEWER_STATE_KEY, type ViewerState } from '../state/viewer.js';
import { resolveThumbnailResourceSrc } from '../utils/getThumbnailSrc.js';
import { normalizeDescriptiveMetadata } from '../utils/metadataNormalization.js';

const ext = (href: () => string, cls: string, ...ch: any[]) =>
    h('a', { href, target: '_blank', rel: 'noreferrer', class: cls }, ...ch);
const dt = (l: any) => h('dt', 'term', l);

export function MetadataPanel(): Node {
    const vs = getCtx<ViewerState>(VIEWER_STATE_KEY)!;
    const m = getMessages();
    const json = () => vs.manifestEntry?.json;
    const desc = computed(() =>
        normalizeDescriptiveMetadata(json(), vs.activeLocale),
    );

    const links = (
        lbl: () => string,
        items: () => { id: string; label: string; format?: string }[],
    ) =>
        show(
            () => items().length > 0,
            () => [
                dt(lbl),
                h(
                    'dd',
                    'detail',
                    list(
                        items,
                        (_it, i) => i,
                        (gi) =>
                            ext(
                                () => gi().id,
                                'link break-all link-block',
                                () => gi().label,
                                show(
                                    () => gi().format,
                                    (f) => [
                                        '\u00a0',
                                        h('span', 'format', () => `(${f()})`),
                                    ],
                                ),
                            ),
                    ),
                ),
            ],
        );

    return show(
        () => vs.showMetadataPanel,
        () =>
            h(
                'div',
                {
                    'data-panel-id': 'metadata',
                    class: 'tri-panel mp',
                    role: 'dialog',
                    'aria-label': () => m.metadata(),
                },
                h(
                    'div',
                    'body',
                    h('h3', 'title', () =>
                        !json()
                            ? m.loading()
                            : desc.get().title || m.metadata_label_fallback(),
                    ),
                    show(
                        () => resolveThumbnailResourceSrc(json()?.thumbnail),
                        (src) =>
                            h(
                                'div',
                                'thumbnail-wrap',
                                h('img', { src, alt: '', class: 'thumbnail' }),
                            ),
                    ),
                    show(
                        () => desc.get().summary,
                        (s) =>
                            sanitizedHtml({
                                html: s,
                                class: 'viewer-html summary',
                            }),
                    ),
                    h(
                        'dl',
                        null,
                        show(
                            () => desc.get().attribution,
                            (a) => [
                                dt(
                                    () =>
                                        desc.get().attributionLabel ||
                                        m.attribution(),
                                ),
                                sanitizedHtml({
                                    tag: 'dd',
                                    html: a,
                                    class: 'viewer-html detail',
                                }),
                            ],
                        ),
                        show(
                            () => desc.get().license,
                            (l) => [
                                dt(() => m.license()),
                                h('dd', 'detail', ext(l, 'link break-all', l)),
                            ],
                        ),
                        () =>
                            desc.get().metadata.flatMap((it) => [
                                dt(it.label),
                                sanitizedHtml({
                                    tag: 'dd',
                                    html: it.value,
                                    class: 'viewer-html detail',
                                }),
                            ]),
                        show(
                            () => desc.get().providers.length > 0,
                            () => [
                                dt(() => m.provider()),
                                h(
                                    'dd',
                                    'detail',
                                    list(
                                        () => desc.get().providers,
                                        (p, i) =>
                                            p.label ||
                                            p.links[0]?.id ||
                                            p.logos[0] ||
                                            i,
                                        (gp) =>
                                            h(
                                                'div',
                                                'provider',
                                                h(
                                                    'div',
                                                    'provider-row',
                                                    list(
                                                        () => gp().logos,
                                                        (l) => l,
                                                        (src) =>
                                                            h(
                                                                'div',
                                                                'provider-logo-wrap',
                                                                h('img', {
                                                                    src,
                                                                    alt: '',
                                                                    class: 'provider-logo',
                                                                }),
                                                            ),
                                                    ),
                                                    show(
                                                        () => gp().label,
                                                        (l) =>
                                                            h(
                                                                'span',
                                                                'provider-label',
                                                                l,
                                                            ),
                                                    ),
                                                ),
                                                show(
                                                    () => gp().links.length > 0,
                                                    () =>
                                                        h(
                                                            'div',
                                                            'provider-links',
                                                            list(
                                                                () =>
                                                                    gp().links,
                                                                (l) => l.id,
                                                                (l) =>
                                                                    ext(
                                                                        () =>
                                                                            l()
                                                                                .id,
                                                                        'link break-all',
                                                                        () =>
                                                                            l()
                                                                                .label,
                                                                    ),
                                                            ),
                                                        ),
                                                ),
                                            ),
                                    ),
                                ),
                            ],
                        ),
                        links(
                            () => m.homepage(),
                            () => desc.get().homepages,
                        ),
                        links(
                            () => m.rendering(),
                            () => desc.get().rendering,
                        ),
                        links(
                            () => m.see_also(),
                            () => desc.get().seeAlso,
                        ),
                        show(
                            () => vs.manifestId,
                            (mid) => [
                                dt(() => m.iiif_manifest_label()),
                                h(
                                    'dd',
                                    'detail',
                                    ext(mid, 'link break-all', mid),
                                ),
                            ],
                        ),
                    ),
                ),
            ),
    );
}
