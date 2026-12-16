import { expect, test, type Locator } from '@playwright/test';

import {
    CANVAS_INFO_RECIPES,
    RECIPE_PANELS,
    TOOLBAR_ONLY_RECIPES,
    type RecipePanel,
} from '../../src/lib/bare-viewer/recipePanels';
import { featureSearch } from '../../src/lib/featureSelection';
import { FEATURES, type Feature } from '../../src/lib/features';
import { HOSTED_VIEWER_PATH } from '../../src/lib/site';
import {
    annotatedManifest,
    audioManifest,
    collectionDocument,
    imageManifest,
    multilingualManifest,
    rangedManifest,
    timedAnnotationManifest,
} from '../fixtures/manifests';
import { recipeUrl } from './helpers/remote';
import {
    MODES,
    PANEL_CONTENT,
    SURFACE,
    TOOLBAR_OPEN,
    VIEWER,
    expectPageClean,
    expectShown,
    menuToggle,
    openSite,
    pluginUi,
    ready,
} from './helpers/site';

const CANNOT_PLAY = '[data-testid="av-cannot-play"]';
const WAVEFORM = '[data-testid="av-waveform"]';
const CUE = '.tri-av-transcript-cue';

/** What a feature promises beyond the panels and menus its config opens. */
const UNCONFIGURED: Record<string, string[]> = {
    'Alternative images': [SURFACE, '.choice-controls'],
    'Media format choice': [SURFACE, '.choice-controls'],
    'Gracefully handle missing images': ['.overlay-cover[role="alert"]'],
    'Sound with waveform': [SURFACE, WAVEFORM],
    'Captions in two languages': [
        SURFACE,
        // “Off” comes first, then one radio for each language.
        '[data-testid="transport-track-list"] [role="radio"]:nth-child(3)',
    ],
    'Video/audio transcription': [
        SURFACE,
        `[data-testid="av-transcript-cues"] ${CUE}`,
    ],
    'Time-based text annotations': [
        SURFACE,
        `[data-testid="av-notes-list"] ${CUE}`,
    ],
};

for (const name of Object.keys(UNCONFIGURED)) {
    if (!FEATURES.some((feature) => feature.name === name)) {
        throw new Error(`no feature is named “${name}”`);
    }
}

function promised({ name, config }: Feature): string[] {
    const panels = Object.entries(PANEL_CONTENT)
        .filter(([key]) => config[key as keyof typeof PANEL_CONTENT]?.open)
        .map(([, content]) => content);
    const plugins = Object.entries(config.plugins ?? {})
        .filter(([, ui]) => ui.open)
        .map(([id]) => pluginUi(id));
    return [
        ...(UNCONFIGURED[name] ?? [SURFACE]),
        ...panels,
        ...plugins,
        ...(config.toolbarOpen ? [TOOLBAR_OPEN] : []),
    ];
}

async function expectInked(canvas: Locator): Promise<void> {
    await expect
        .poll(
            () =>
                canvas.evaluate((drawn: HTMLCanvasElement) => {
                    const { width, height } = drawn;
                    if (width === 0 || height === 0) return false;
                    const pixels = drawn
                        .getContext('2d')
                        ?.getImageData(0, 0, width, height).data;
                    return pixels?.some(
                        (value, at) => at % 4 === 3 && value > 0,
                    );
                }),
            { message: 'the waveform is drawn' },
        )
        .toBe(true);
}

async function expectFeatureShown(
    viewer: Locator,
    feature: Feature,
): Promise<void> {
    for (const selector of promised(feature)) {
        await expectShown(viewer, selector);
        if (selector === WAVEFORM) {
            await expectInked(
                viewer.locator(selector).filter({ visible: true }).first(),
            );
        }
    }
    if (feature.config.openMenu) {
        await expect(
            menuToggle(viewer, feature.config.openMenu),
        ).toHaveAttribute('aria-expanded', 'true');
    }
    if (feature.group === 'Sound and Video Features') {
        await expectShown(viewer, '[data-testid="av-stage"]');
        await expect(
            viewer.locator(CANNOT_PLAY).filter({ visible: true }),
        ).toHaveCount(0);
    }
}

type Stage = {
    name: string;
    recipe: string;
    documents: (url: string) => Record<string, unknown>;
    shows: string[];
    lacks?: string[];
};

// Never served, so the AV stages are scanned as the reader of a failed stream sees them.
const media = (url: string) => `${url}/tone.wav`;

/** The viewer offers the popover only for a canvas that says something about itself. */
function describedAudio(url: string): unknown {
    const manifest = audioManifest(url, media(url)) as {
        items: Record<string, unknown>[];
    };
    manifest.items[0].summary = { en: ['A tone held for one second.'] };
    return manifest;
}

function collection(url: string): Record<string, unknown> {
    const document = collectionDocument(url) as { items: { id: string }[] };
    return Object.fromEntries([
        [url, document],
        ...document.items.map(({ id }) => [id, imageManifest(id)]),
    ]);
}

const PANEL_STAGES: Record<RecipePanel, Pick<Stage, 'documents' | 'shows'>> = {
    information: {
        documents: (url) => ({ [url]: multilingualManifest(url) }),
        shows: [SURFACE, PANEL_CONTENT.information],
    },
    annotations: {
        documents: (url) => ({ [url]: annotatedManifest(url) }),
        shows: [SURFACE, PANEL_CONTENT.annotations],
    },
    collection: {
        documents: collection,
        shows: [SURFACE, PANEL_CONTENT.collection],
    },
    structures: {
        documents: (url) => ({ [url]: rangedManifest(url) }),
        shows: [SURFACE, PANEL_CONTENT.structures],
    },
    av: {
        documents: (url) => ({
            [url]: timedAnnotationManifest(url, media(url)),
        }),
        shows: [pluginUi('av'), CANNOT_PLAY],
    },
};

const PANEL_RECIPES = new Map<RecipePanel, string>();
for (const [recipe, panel] of RECIPE_PANELS) {
    if (!PANEL_RECIPES.has(panel)) PANEL_RECIPES.set(panel, recipe);
}

const PANELS = '[data-panel-id]';

const EDITOR = FEATURES.findIndex(
    ({ config }) => config.plugins?.['annotation-editor']?.open,
);
if (EDITOR < 0) throw new Error('no feature opens the annotation editor');

const STAGES: readonly Stage[] = [
    ...Object.entries(PANEL_STAGES).map(([panel, stage]) => {
        const recipe = PANEL_RECIPES.get(panel as RecipePanel);
        if (!recipe) throw new Error(`no recipe opens the ${panel} panel`);
        return { name: `the ${panel} panel`, recipe, ...stage };
    }),
    ...[...CANVAS_INFO_RECIPES].slice(0, 1).map((recipe) => ({
        name: 'canvas information',
        recipe,
        documents: (url: string) => ({ [url]: describedAudio(url) }),
        shows: ['.canvas-info-wrap .popover', CANNOT_PLAY],
    })),
    ...[...TOOLBAR_ONLY_RECIPES].slice(0, 1).map((recipe) => ({
        name: 'the toolbar alone',
        recipe,
        documents: (url: string) => ({ [url]: imageManifest(url) }),
        shows: [SURFACE, TOOLBAR_OPEN],
        lacks: [PANELS],
    })),
    {
        name: 'no chrome',
        recipe: '0001-mvm-image',
        documents: (url) => ({ [url]: imageManifest(url) }),
        shows: [SURFACE],
        lacks: [PANELS, TOOLBAR_OPEN],
    },
];

test('the hosted viewer has a stage for every kind of recipe', () => {
    expect(STAGES).toHaveLength(Object.keys(PANEL_STAGES).length + 3);
});

for (const mode of MODES) {
    test.describe(`site ${mode}`, () => {
        for (const [at, feature] of FEATURES.entries()) {
            test(`/features/ “${feature.name}” is axe-clean`, async ({
                page,
            }) => {
                await openSite(page, `/features/${featureSearch(at)}`, mode);
                await ready(page);
                await expect(
                    page.locator('.featstage__opt[aria-checked="true"]'),
                ).toContainText(feature.name);
                await expectFeatureShown(page.locator(VIEWER), feature);
                await ready(page);
                await expectPageClean(
                    page,
                    `feature “${feature.name}” (site ${mode})`,
                );
            });
        }

        test('/features/ an annotation body being edited is axe-clean', async ({
            page,
        }) => {
            await openSite(page, `/features/${featureSearch(EDITOR)}`, mode);
            await ready(page);
            const viewer = page.locator(VIEWER);
            for (const name of ['Create', 'Whole canvas', 'Add Content']) {
                await viewer.getByRole('button', { name, exact: true }).click();
            }
            await expectShown(viewer, 'select.tri-ae-body-purpose');
            await expectShown(viewer, 'button.tri-ae-body-remove');
            await ready(page);
            await expectPageClean(
                page,
                `annotation body being edited (site ${mode})`,
            );
        });

        for (const { name, recipe, documents, shows, lacks } of STAGES) {
            test(`/viewer/ on a recipe that opens ${name} is axe-clean`, async ({
                page,
            }) => {
                const url = recipeUrl(recipe);
                await openSite(
                    page,
                    `${HOSTED_VIEWER_PATH}?iiif-content=${encodeURIComponent(url)}`,
                    mode,
                    documents(url),
                );
                const viewer = page.locator(VIEWER);
                for (const selector of shows) {
                    await expectShown(viewer, selector);
                }
                for (const selector of lacks ?? []) {
                    await expect(
                        viewer.locator(selector).filter({ visible: true }),
                    ).toHaveCount(0);
                }
                await ready(page);
                await expectPageClean(
                    page,
                    `/viewer/ ${recipe}, ${name} (site ${mode})`,
                );
            });
        }
    });
}
