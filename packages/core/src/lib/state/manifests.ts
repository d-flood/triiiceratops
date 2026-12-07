import { signal, type Signal } from '../reactive.js';
import type { RequestConfig } from '../types/config.js';
import { fetchJson } from '../utils/fetchJson.js';
import { getCanvasId, getResourceId } from '../utils/iiifIds.js';
import {
    asArray,
    getCanvasesForSequence,
    getSequenceCount as countSequences,
} from '../utils/iiifParsing.js';
import { parseStructures, type StructureNode } from '../utils/structures.js';
import { logger } from '../logging/logger.js';

/**
 * One manifest's entry in the cache: the **raw JSON as fetched**, the fetch
 * error if there was one, and whether a fetch is in flight. Nothing here is
 * parsed or wrapped — the cache holds the document, and the first-party
 * enumerators in `utils/iiifParsing` read it.
 */
export interface ManifestEntry {
    json?: any;
    error?: any;
    isFetching?: boolean;
}

export class ManifestsState {
    #keysVer = signal(0);
    #vers = new Map<PropertyKey, Signal<number>>();
    #ver(prop: PropertyKey): Signal<number> {
        let v = this.#vers.get(prop);
        if (!v) this.#vers.set(prop, (v = signal(0)));
        return v;
    }
    #bump(prop: PropertyKey, keys: boolean): void {
        const v = this.#ver(prop);
        v.set(v.peek() + 1);
        if (keys) this.#keysVer.set(this.#keysVer.peek() + 1);
    }
    manifests: Record<string, ManifestEntry> = new Proxy(
        {},
        {
            get: (target, prop, receiver) => {
                this.#ver(prop).get();
                return Reflect.get(target, prop, receiver);
            },
            set: (target, prop, value, receiver) => {
                const had = Reflect.has(target, prop);
                if (had && Object.is(Reflect.get(target, prop), value))
                    return true;
                const ok = Reflect.set(target, prop, value, receiver);
                this.#bump(prop, !had);
                return ok;
            },
            deleteProperty: (target, prop) => {
                const had = prop in target;
                const ok = Reflect.deleteProperty(target, prop);
                if (had) this.#bump(prop, true);
                return ok;
            },
            ownKeys: (target) => {
                this.#keysVer.get();
                return Reflect.ownKeys(target);
            },
            has: (target, prop) => {
                this.#ver(prop).get();
                return Reflect.has(target, prop);
            },
        },
    );
    #pendingFetches = new Map<string, Promise<void>>();
    #structureSequences = new WeakMap<object, any[][]>();
    #sequenceCanvases = new WeakMap<object, any[][]>();
    #canvasById = new WeakMap<object, Map<string, any>>();
    #annotationViews = new WeakMap<object, WeakMap<object, any>>();

    registerManifest(manifestId: string, json: any): void {
        this.manifests[manifestId] = {
            json,
            isFetching: false,
        };
    }

    #rawJsonOf(manifestId: string): any {
        return this.manifests[manifestId]?.json;
    }

    /**
     * Fetch a IIIF resource by URL and return the raw JSON.
     * Does not register it as a manifest. Used for collection detection.
     */
    async fetchResource(
        url: string,
        requestConfig?: RequestConfig,
    ): Promise<any> {
        return fetchJson(url, requestConfig);
    }

    async fetchManifest(manifestId: string, requestConfig?: RequestConfig) {
        const existing = this.manifests[manifestId];
        if (existing?.isFetching) {
            await this.#pendingFetches.get(manifestId);
            return;
        }
        if (existing?.json) {
            return; // Already fetched or fetching
        }

        this.manifests[manifestId] = { isFetching: true };

        const pendingFetch = fetchJson(manifestId, requestConfig).then((json) =>
            this.registerManifest(manifestId, json),
        );
        this.#pendingFetches.set(manifestId, pendingFetch);

        try {
            await pendingFetch;
        } catch (error: any) {
            this.manifests[manifestId] = {
                error: error.message,
                isFetching: false,
            };
        } finally {
            this.#pendingFetches.delete(manifestId);
        }
    }

    clearManifest(manifestId: string): void {
        delete this.manifests[manifestId];
    }

    getManifestEntry(manifestId: string): ManifestEntry | undefined {
        return this.manifests[manifestId];
    }

    /**
     * External annotation lists already requested, whether or not they have
     * arrived — the in-flight guard for {@link fetchAnnotationList}.
     *
     * The comment on that method's first line always claimed "already fetched or
     * fetching", but `this.manifests[url]` is only written once the response has
     * been parsed, so every call made before then started its own request. That
     * was survivable while annotations were read for one canvas on one navigation;
     * it is not now that the annotation surfaces follow the viewport and a scroll
     * through a manifest asks about each folio as it arrives.
     *
     * A plain `Set`, deliberately not reactive: nothing renders from it.
     */

    #inFlightAnnotationLists = new Set<string>();

    async fetchAnnotationList(url: string) {
        // Already fetched, or fetching.
        if (this.manifests[url] || this.#inFlightAnnotationLists.has(url))
            return;

        this.#inFlightAnnotationLists.add(url);
        try {
            const response = await fetch(url);
            if (response.ok) {
                const data = await response.json();
                this.manifests[url] = { json: data };
            } else {
                logger.error(`annotation list failed: ${url}`);
            }
        } catch (e) {
            logger.error(`annotation list errored: ${url}`, e);
        } finally {
            // Released either way: a failed list must be retryable, and leaving
            // the url marked would make one network blip permanent.
            this.#inFlightAnnotationLists.delete(url);
        }
    }

    #getStructureSequences(manifestId: string): any[][] {
        const manifestJson = this.#rawJsonOf(manifestId);
        if (!manifestJson || typeof manifestJson !== 'object') return [];

        let sequences = this.#structureSequences.get(manifestJson);
        if (!sequences) {
            sequences = parseStructureSequences(manifestJson);
            this.#structureSequences.set(manifestJson, sequences);
        }
        return sequences;
    }

    /**
     * The enumerated canvases only — the same list the viewer renders, so an
     * annotation is always read against the canvas that is on screen.
     *
     * A Canvas the enumerator does not reach is not looked for. That is not the
     * same as a malformed manifest: `iiifParsing`'s enumeration reads
     * `mediaSequences ?? sequences` as a *priority*, so a spec-valid IxIF
     * wrapper carrying both (see the `vendored/audio.json` fixture) has the
     * canvases of its `sequences` de-prioritized and therefore invisible here.
     * Such a canvas is one this viewer never renders, so it has no annotations
     * to read.
     */
    #getCanvasJson(manifestId: string, canvasId: string): any | null {
        const manifestJson = this.#rawJsonOf(manifestId);
        if (!manifestJson || typeof manifestJson !== 'object') return null;

        let byId = this.#canvasById.get(manifestJson);
        if (!byId) {
            byId = new Map();
            const sequenceCount = countSequences(manifestJson);
            for (let index = 0; index < sequenceCount; index++) {
                for (const canvas of this.#canvasesOf(manifestJson, index)) {
                    const id = getCanvasId(canvas);
                    if (!byId.has(id)) byId.set(id, canvas);
                }
            }
            this.#canvasById.set(manifestJson, byId);
        }
        return byId.get(canvasId) ?? null;
    }

    #canvasesOf(manifestJson: any, sequenceIndex: number): any[] {
        if (!manifestJson || typeof manifestJson !== 'object') return [];
        let bySequence = this.#sequenceCanvases.get(manifestJson);
        if (!bySequence) {
            bySequence = [];
            this.#sequenceCanvases.set(manifestJson, bySequence);
        }
        return (bySequence[sequenceIndex] ??= getCanvasesForSequence(
            manifestJson,
            sequenceIndex,
        ));
    }

    #getCanvasAnnotationListRefs(canvasJson: any): string[] {
        // Plain `Set`: deduplicates the refs of one canvas and is spread into
        // the returned array before this call ends, so its mutation is never
        // observed.

        const ids = new Set<string>();

        canvasJson?.otherContent?.forEach((content: any) => {
            const id = getResourceId(content);
            if (id && !content.resources) {
                ids.add(id);
            }
        });

        canvasJson?.annotations?.forEach((content: any) => {
            const id = getResourceId(content);
            if (id && !content.items) {
                ids.add(id);
            }
        });

        return [...ids];
    }

    async ensureCanvasAnnotations(
        manifestId: string,
        canvasId: string,
        sourceId?: string,
    ) {
        const canvasJson = this.#getCanvasJson(manifestId, canvasId);
        if (!canvasJson) {
            return [];
        }

        const annotationListRefs = this.#getCanvasAnnotationListRefs(
            canvasJson,
        ).filter((id) => !sourceId || id === sourceId);
        await Promise.all(
            annotationListRefs.map(async (url) => {
                if (!this.manifests[url]) {
                    await this.fetchAnnotationList(url);
                }
            }),
        );

        return this.getAnnotations(manifestId, canvasId, sourceId);
    }

    /** The manifest's parsed structures, read from its raw JSON. */
    getStructures(manifestId: string): StructureNode[] {
        return parseStructures(this.#rawJsonOf(manifestId));
    }

    /**
     * How many sequences the active manifest offers, as the sequence picker
     * counts them. Ranges with `behavior: "sequence"` define the sequences when
     * the manifest has any; the manifest's own sequences are the fallback.
     */
    getSequenceCount(manifestId: string): number {
        return (
            this.#getStructureSequences(manifestId).length ||
            countSequences(this.#rawJsonOf(manifestId))
        );
    }

    /**
     * The canvases of one sequence, as **raw IIIF Canvas JSON** — v2 or v3 as
     * the manifest authored it, never a library object. Read them with core's
     * version-neutral helpers rather than by branching on IIIF version.
     *
     * Structure-derived sequences take priority, as above. `sequenceIndex` is
     * clamped into range in either case.
     */
    getCanvases(manifestId: string, sequenceIndex: number = 0): any[] {
        const structureSequences = this.#getStructureSequences(manifestId);
        if (structureSequences.length) {
            return structureSequences[
                Math.max(
                    0,
                    Math.min(sequenceIndex, structureSequences.length - 1),
                )
            ];
        }

        return this.#canvasesOf(this.#rawJsonOf(manifestId), sequenceIndex);
    }

    /**
     * Manifest-defined annotations only, read synchronously from whatever the
     * cache already holds. Plugin-written display state (user annotations) is
     * per-viewer on `ViewerState` (ADR 0007); the shared manifest cache is not
     * plugin-facing and no longer stores it. The viewer merges its own user
     * annotations on top of this result.
     */
    getAnnotations(manifestId: string, canvasId: string, sourceId?: string) {
        const canvasJson = this.#getCanvasJson(manifestId, canvasId);
        if (!canvasJson) return [];

        const annotations: any[] = [];
        let views = this.#annotationViews.get(canvasJson);
        if (!views) {
            views = new WeakMap();
            this.#annotationViews.set(canvasJson, views);
        }

        // Reuses one view per raw annotation so repeat reads allocate nothing and keep identity.
        const attachCanvasContext = (annotation: any) => {
            if (!annotation || typeof annotation !== 'object') {
                return annotation;
            }

            let view = views.get(annotation);
            if (!view) {
                view = {
                    ...annotation,
                    __triiiceratopsCanvas: {
                        id: getCanvasId(canvasJson) || canvasId,
                        width: canvasJson.width,
                        height: canvasJson.height,
                    },
                    __triiiceratopsAnnotationOrigin: 'manifest',
                };
                views.set(annotation, view);
            }
            return view;
        };

        const appendItems = (value: any) => {
            for (const item of asArray(value)) {
                annotations.push(attachCanvasContext(item));
            }
        };

        const collectPages = (
            pages: any[] | undefined,
            inlineField: 'resources' | 'items',
        ) => {
            pages?.forEach((content: any) => {
                const id = getResourceId(content);
                if (sourceId && id !== sourceId) return;
                const inlineItems = content[inlineField];
                if (id && !inlineItems) {
                    const externalJson = this.manifests[id]?.json;
                    if (externalJson) {
                        appendItems(
                            externalJson.resources || externalJson.items,
                        );
                    } else {
                        this.fetchAnnotationList(id);
                    }
                } else {
                    appendItems(inlineItems);
                }
            });
        };

        collectPages(canvasJson.otherContent, 'resources');
        collectPages(canvasJson.annotations, 'items');

        return annotations;
    }
}

export const manifestsState = new ManifestsState();

function parseStructureSequences(manifestJson: any): any[][] {
    // Top-level ranges only, as the sequence picker has always counted
    // them: `parseStructures` nests a child Range under its parent rather
    // than returning it here, so a `sequence` marker deeper in the tree
    // defines no sequence of its own.
    const sequenceRanges = parseStructures(manifestJson).filter((range) =>
        range.behaviors.includes('sequence'),
    );

    if (!sequenceRanges.length) {
        return [];
    }

    // Every canvas the manifest declares, keyed by id, so that a range's
    // canvas references can be resolved to the canvases themselves. Walks
    // the raw JSON through the first-party enumerator.
    //
    // Plain `Map`: this lookup is built and consumed inside this call and
    // never escapes it, so nothing can observe its mutation.

    const canvasById = new Map<string, any>();
    const sequenceCount = countSequences(manifestJson);

    for (let index = 0; index < sequenceCount; index++) {
        for (const canvas of getCanvasesForSequence(manifestJson, index)) {
            const canvasId = getCanvasId(canvas);

            if (canvasId && !canvasById.has(canvasId)) {
                canvasById.set(canvasId, canvas);
            }
        }
    }

    return sequenceRanges
        .map((range) =>
            range.canvasIds
                .map((canvasId) => canvasById.get(canvasId))
                .filter(Boolean),
        )
        .filter((sequence) => sequence.length > 0);
}
