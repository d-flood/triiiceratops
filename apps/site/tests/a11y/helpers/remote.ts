import { test, type Page } from '@playwright/test';

import {
    audioManifest,
    imageManifest,
    rangedManifest,
    twoCanvasManifest,
} from '../../fixtures/manifests';

type Painting = { body: Record<string, unknown>; [key: string]: unknown };
type Canvas = {
    id: string;
    items: { items: Painting[]; [key: string]: unknown }[];
    [key: string]: unknown;
};
type Manifest = { items: Canvas[]; [key: string]: unknown };

type StandIn = (url: string, localSound: string) => unknown;

const COOKBOOK = 'https://iiif.io/api/cookbook/recipe';
const WELLCOME = 'https://iiif.wellcomecollection.org';
const SEARCH = `${WELLCOME}/search/v2/b18035723`;
const PAGES = [1, 2, 3, 4, 5].map(
    (page) =>
        `${WELLCOME}/presentation/b18035723/canvases/b18035723_000${page}.JP2`,
);

export function recipeUrl(recipe: string): string {
    return `${COOKBOOK}/${recipe}/manifest.json`;
}

function annotationPage(id: string, items: unknown[]): unknown {
    return { id, type: 'AnnotationPage', items };
}

function rightToLeft(url: string): unknown {
    return {
        ...(twoCanvasManifest(url) as Manifest),
        viewingDirection: 'right-to-left',
    };
}

function imageChoice(url: string): unknown {
    const manifest = twoCanvasManifest(url) as Manifest;
    const [canvas, other] = manifest.items;
    const [painting] = canvas.items[0].items;
    painting.body = {
        type: 'Choice',
        items: [
            { ...painting.body, label: { en: ['Natural Light'] } },
            { ...other.items[0].items[0].body, label: { en: ['X-Ray'] } },
        ],
    };
    manifest.items = [canvas];
    return manifest;
}

function composite(url: string): unknown {
    const manifest = twoCanvasManifest(url) as Manifest;
    const [canvas, other] = manifest.items;
    canvas.items[0].items.push({
        ...other.items[0].items[0],
        target: `${canvas.id}#xywh=2,2,4,4`,
    });
    manifest.items = [canvas];
    return manifest;
}

const FRAME = { width: 640, height: 360 };

/** The site hosts no video, so a video stage plays its sound file. */
function video(url: string, media: string): Manifest {
    const manifest = audioManifest(url, media) as Manifest;
    const [canvas] = manifest.items;
    Object.assign(canvas, FRAME);
    Object.assign(canvas.items[0].items[0].body, FRAME, {
        type: 'Video',
        format: 'video/mp4',
    });
    return manifest;
}

function cues(line: string): string {
    return `data:text/vtt,${encodeURIComponent(
        `WEBVTT\n\n00:00.000 --> 00:01.000\n${line}\n`,
    )}`;
}

function captioned(url: string, media: string): unknown {
    const manifest = video(url, media);
    const [canvas] = manifest.items;
    canvas.annotations = [
        annotationPage(
            `${url}/captions`,
            [
                ['en', 'Captions in WebVTT format', 'For you, ladies.'],
                ['it', 'Sottotitoli in formato WebVTT', 'Per voi signore.'],
            ].map(([language, label, line]) => ({
                id: `${url}/captions/${language}`,
                type: 'Annotation',
                motivation: 'supplementing',
                body: {
                    id: cues(line),
                    type: 'Text',
                    format: 'text/vtt',
                    label: { [language]: [label] },
                    language,
                },
                target: canvas.id,
            })),
        ),
    ];
    return manifest;
}

function placeholder(url: string, media: string): unknown {
    const manifest = video(url, media);
    const [still] = (imageManifest(`${url}/placeholder`) as Manifest).items;
    manifest.items[0].placeholderCanvas = still;
    return manifest;
}

function formatChoice(url: string, media: string): unknown {
    const manifest = audioManifest(url, media) as Manifest;
    const [painting] = manifest.items[0].items[0].items;
    painting.body = {
        type: 'Choice',
        items: [
            ['ALAC', 'audio/alac'],
            ['MP3', 'audio/mpeg'],
            ['FLAC', 'audio/flac'],
            ['OGG Vorbis OGG', 'audio/ogg'],
            ['MPEG2', 'audio/mpeg'],
            ['WAV', 'audio/wav'],
        ].map(([label, format]) => ({
            ...painting.body,
            id: `${media}#${label}`,
            format,
            label: { en: [label] },
        })),
    };
    return manifest;
}

function note(url: string): unknown {
    const manifest = imageManifest(url) as Manifest;
    const [canvas] = manifest.items;
    canvas.annotations = [
        annotationPage(`${url}/notes`, [
            {
                id: url.replace('manifest.json', 'annotation/p0001-comment'),
                type: 'Annotation',
                motivation: 'commenting',
                body: {
                    type: 'Choice',
                    items: [
                        ['ja', '袋に包まれた琴'],
                        ['en', 'Koto with a cover being carried'],
                    ].map(([language, value]) => ({
                        type: 'TextualBody',
                        language,
                        format: 'text/plain',
                        value,
                    })),
                },
                target: `${canvas.id}#xywh=1,1,4,4`,
            },
        ]),
    ];
    return manifest;
}

function searchable(url: string): unknown {
    const manifest = imageManifest(url) as Manifest;
    const [canvas] = manifest.items;
    const [painting] = canvas.items[0].items;
    manifest.items = PAGES.map((id) => ({
        ...canvas,
        id,
        items: [
            {
                ...canvas.items[0],
                id: `${id}/page`,
                items: [{ ...painting, id: `${id}/painting`, target: id }],
            },
        ],
    }));
    manifest.service = [{ id: SEARCH, type: 'SearchService2' }];
    return manifest;
}

function hits(url: string): unknown {
    return {
        '@context': 'http://iiif.io/api/search/2/context.json',
        id: url,
        type: 'AnnotationPage',
        items: PAGES.slice(3).map((page, at) => ({
            id: `${url}/hit/${at}`,
            type: 'Annotation',
            motivation: 'painting',
            body: {
                type: 'TextualBody',
                format: 'text/plain',
                value: 'Wunder der Vererbung',
            },
            target: `${page}#xywh=1,${at + 1},4,2`,
        })),
    };
}

const STAND_INS: Record<string, StandIn> = {
    [`${COOKBOOK}/0010-book-2-viewing-direction/manifest-rtl.json`]:
        rightToLeft,
    [recipeUrl('0001-mvm-image')]: imageManifest,
    [recipeUrl('0024-book-4-toc')]: rangedManifest,
    [recipeUrl('0033-choice')]: imageChoice,
    [recipeUrl('0036-composition-from-multiple-images')]: composite,
    [recipeUrl('0074-multiple-language-captions')]: captioned,
    [recipeUrl('0013-placeholderCanvas')]: placeholder,
    [recipeUrl('0434-choice-av')]: formatChoice,
    [recipeUrl('0346-multilingual-annotation-body')]: note,
    [recipeUrl('0003-mvm-video')]: video,
    [`${WELLCOME}/presentation/b18035723`]: searchable,
    [`${WELLCOME}/presentation/v2/b18035723`]: searchable,
    [`${WELLCOME}/presentation/v3/b18035723`]: searchable,
    [SEARCH]: hits,
};

export async function serveRemote(
    page: Page,
    documents: Record<string, unknown> = {},
): Promise<void> {
    const site = new URL(test.info().project.use.baseURL ?? '');
    const sound = new URL('/material/sound/media/columbias-pride.mp3', site);

    await page.route(
        (url) => url.origin !== site.origin,
        (route) => {
            const url = new URL(route.request().url());
            const address = url.origin + url.pathname;
            const body =
                documents[url.href] ??
                STAND_INS[address]?.(address, sound.href);
            if (body === undefined) return route.abort();
            return route.fulfill({
                contentType: 'application/json',
                body: JSON.stringify(body),
            });
        },
    );
}
