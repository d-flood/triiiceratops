#!/usr/bin/env node
// Chunked-dist and core-runtime gate.
//
// This plugin's builds bundle none of core's own utilities: both read them off
// `window.Triiiceratops.core` through the forwarders core's `pluginBuild.ts`
// generates. That saving is invisible in source and easy to lose to a config
// edit, and it would be lost silently, because a bundle carrying its own copy
// works perfectly well. So the built artifacts are inspected here, after the
// build, the way core's own `check:element-artifact` inspects its element bundle.
//
// The same reasoning covers this plugin's OTHER deviation, the multi-file dist:
// the entry's lazy halves live in sibling chunks, and an entry that quietly
// swallowed one of them would also work perfectly well — it would just cost
// every page hundreds of kilobytes of hls.js it need not. So the chunks are
// checked for here too: present, referenced by BOTH entries as the one shared
// set, free of the entry's markers, and free of imports.
//
// That last one is what makes the shared set safe. The chunks are the ES build's
// output, and that build externalizes the SDK and core for a consumer's bundler
// to resolve — but the same files are also `import()`ed by a `<script>` page,
// which has no bundler and no import map, so a bare specifier left in one would
// be unresolvable at runtime. All four are import-free today; an import in one
// is either that unresolvable specifier or a shared eager chunk the ESM entry
// also loads, and neither may ship, so the check is for none at all.
//
// To verify this gate once: drop `chunkedIife()` out of the IIFE build's plugin
// list, or drop `chunkFileNames` out of the ES build's output options so the
// chunks come out hashed.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iifePath = join(packageRoot, 'dist', 'iife.js');
const esmPath = join(packageRoot, 'dist', 'index.js');
/**
 * The chunk files an entry actually imports, read out of the entry itself.
 *
 * Derived rather than listed, so that a chunk this script has never heard of
 * still gets inspected: a hard-coded list is a gate that reports green over an
 * artifact it never opened, and the next lazy half added to `vite.config.ts`
 * would ship unexamined. Two specifier shapes, one per format: the ESM entry's
 * relative path, and the IIFE's minified `import(<resolver>("name"))`, which is
 * what `chunkedIife()` rewrites it to. The same derivation as
 * `src/lazy-chunks.guard.test.ts`.
 */
function importedChunks(entry) {
    const names = new Set();
    for (const [, name] of entry.matchAll(
        /import\(\s*["']\.\/([^"']+\.js)["']\s*\)/g,
    )) {
        names.add(name);
    }
    for (const [, name] of entry.matchAll(
        /import\(\s*[A-Za-z_$][\w$]*\(\s*["']([^"'/]+\.js)["']\s*\)\s*\)/g,
    )) {
        names.add(name);
    }
    return [...names];
}

/**
 * The lazy chunks this script knows by name: emitted file name → a string only
 * that chunk's own code can have put in the bundle it appears in.
 *
 * `samples_per_pixel` is a key in the JSON waveform format, read by the
 * parsers; `manifestLoadError` is one of hls.js's own error details; the
 * sequencer's is a phrase from a normalization warning only the segment-map
 * builder can emit. None is reachable from the eager graph, so finding one in the entry means that
 * chunk's bytes have been folded back into it.
 *
 * This map is the inlining detector only. What is CHECKED is the derived list
 * above; a new chunk with no marker here is still enumerated, still fetched by
 * name, and still checked for imports — it just has no inlining marker of its own
 * until one is added.
 */
const CHUNK_MARKERS = {
    'av-timeline.js': 'samples_per_pixel',
    'av-hls.js': 'manifestLoadError',
    'av-sequencer.js': 'cannot be placed on the canvas timeline',
    'av-transcript.js': 'tri-av-transcript-cues',
};

/**
 * A chunk's `import`/`export … from` statements, if it has any. Minified ESM
 * writes them without spaces around the specifier and hoists them to the top,
 * so the source shapes are `import"x"`, `import x from"y"` and `export{a}from"y"`.
 */
const IMPORT_STATEMENT =
    /(?:^|[;\n])(?:import|export)\s*(?:[\w${},*\s]*?from)?\s*["'][^"']+["']/g;

/** Where both entries read core's utilities from: the runtime forwarders. */
const CORE_RUNTIME = /window\.Triiiceratops\.core(?![A-Za-z0-9_$])/;

/**
 * Gzip ceiling for the IIFE entry, in bytes.
 *
 * A ratchet a few bytes above the recorded actual, not a budget to spend: it is
 * set from a measurement and moved only by a change that is worth its bytes.
 * Re-derive the actual with `pnpm build`, then gzip `dist/iife.js` at level 9 —
 * the same level this script uses — which currently reads **15,033**. The head
 * over it is ~30 bytes, and can be that tight because this artifact is
 * path-independent: a build in a git worktree and a build on the mainline
 * checkout agree to the byte.
 *
 * The playback chrome is NOT in this number and must never come back into it:
 * core renders it, from the view model `src/transportChrome.ts` registers
 * through `registerTransportChrome`. What this bundle carries of the transport
 * is that view model, its formatting, and the six icon descriptors.
 *
 * What those eager bytes are:
 *
 * - the stage: the lane layout and its styling, the projection's clip to the
 *   overlay container, the companion query core answers, and the tap/pan seam
 *   that keeps a plain-audio canvas draggable;
 * - temporal offsets and the playlist behaviors — the offset seeker, reading
 *   `behavior`, and the end-of-timeline decision. Eager because a manifest
 *   `start`, a chapter's `#t=` and `auto-advance` are all settled on the
 *   navigation that first shows a canvas, and none of them can wait for a chunk;
 * - captions: detecting VTT tracks in both manifest shapes, attaching them as
 *   native `<track>` children, and naming the loaded ones for the track control
 *   core renders;
 * - the HLS playability gate, which decides whether the hls.js chunk is needed
 *   at all and must therefore be in the entry;
 * - Choice selection: the playability probe, the swap that keeps the reader's
 *   place across a rendition change, and the subscription to core's selection
 *   state. About 450 of the total, and eager of necessity — which alternative is
 *   attached is settled while the stage is being built, so nothing here can wait
 *   for a chunk any more than the HLS gate above it can;
 * - the canvas timeline's EAGER half, about 545 bytes: the optional timeline
 *   AVState reads canvas time through, the resume-aware source swap the seam
 *   uses, per-body caption eligibility, the loader that fetches the sequencer
 *   for a canvas whose scan came back temporally composed, the readiness
 *   tri-state that keeps a deep link from being clamped by the first body's
 *   duration while that loader is in flight, and the waveform fence. The
 *   segment map, the seam, the buffered-span mapping and the preloading are
 *   all in the chunk;
 * - the transcript's EAGER half, about 875 bytes: which loaded track the
 *   current canvas's transcript reads, the text track and canvas-time shift it
 *   reads cues through, the `rendering` scan that finds an untimed transcript
 *   file on a canvas carrying no VTT, the answer the control-bar button is
 *   rendered on, and the mount/release of the chunk against the panel's host
 *   node. Both renderers — the cue list with its keyboard behaviour and
 *   scroll-follow, and the untimed file's fetch, paragraph reflow and
 *   fetch-failure link — are in `dist/av-transcript.js`, which is fetched only
 *   for a canvas that actually offers one of them;
 * - the ruler's EAGER half, about 180 bytes: the `await import()` that fetches
 *   the timeline chunk for a canvas with a lane to graduate, the handover that
 *   builds the surface out of it, and the chrome band the ruler is clipped
 *   against so its graduations do not end up under the control bar.
 *   Everything that knows what a tick is — the interval ladder, the labels and
 *   the drawing — is in `dist/av-timeline.js` beside the waveform, which the
 *   ruler shares its lane geometry with;
 * - the timed manifest annotations' EAGER half, about 495 bytes: the scan that
 *   turns a canvas's `commenting` annotations into timed entries (cookbook
 *   0103), the answer the panel control is rendered on, the two catalog
 *   strings, and their normalization onto the scrubber as the marks core draws
 *   there — about 145 bytes of that total, and eager for the reason the scan
 *   is: the marks ride the view model core reads on the playback cadence, and a
 *   reader must be able to SEE that a recording carries commentary without
 *   first opening the panel that would fetch the chunk. Eager because the chunk is built self-contained and so cannot
 *   reach core's `#t=` parser, and because the entries ARE the value handed
 *   across the port; the section that renders them is in the same lazy chunk as
 *   the transcript;
 * - the curator-facing degradation warnings. One cause line each: what failed, the names or URL
 *   involved, the remedy, and a docs pointer. The explanation of why the term
 *   means what it does is in the docs, not in bytes on every page.
 *
 * **The lazy chunks must never enter this number.** They are fetched on demand,
 * they have ceilings of their own in {@link MAX_CHUNK_GZIP}, and the marker
 * checks below are what prove they are still out. A chunk folded back into the
 * entry would show up here as a jump of roughly its standalone size less what
 * the minifier saves by sharing scope — for the waveform that was about 1,755
 * rather than its full standalone figure — so this ceiling alone is not a
 * reliable detector of it, and the markers are.
 *
 * The real ceiling on total shipped weight is the competitive pair budget in
 * `scripts/size-check.mjs`.
 */
const MAX_IIFE_GZIP = 15_063;

/**
 * Gzip ceilings for the lazy chunks, in bytes, by emitted file name.
 *
 * The same ratchet as {@link MAX_IIFE_GZIP}, for the bytes a reader pays only
 * on the canvas that needs them. They are ratcheted separately and reported
 * separately BECAUSE they are separate downloads: hls.js's ~178 KB is what a
 * reader of an HLS manifest fetches and what a reader of progressive MP4s never
 * does, so folding it into one figure with the entry would describe a payload
 * nobody receives.
 *
 * These sit a few bytes above the measured actual for the same reason the entry
 * ceiling can: nothing here compiles from an absolute path, so a worktree build
 * and a mainline build agree to the byte. They include the ~120 bytes of
 * `@__PURE__` annotations the ES build preserves for a consumer's bundler to
 * tree-shake with, which a `<script>` page loading the same file reads as
 * comments — the whole cost of one set of chunks rather than one per format. Their whole job is to fail if the
 * terser pass in `vite.config.ts` silently stops running over a chunk, which is
 * otherwise invisible — the chunk still works, it is just three times its size.
 * A chunk with no entry here is not checked; add one when a chunk is added.
 */
const MAX_CHUNK_GZIP = {
    'av-timeline.js': 3_200,
    'av-sequencer.js': 1_837,
    'av-transcript.js': 2_698,
    'av-hls.js': 178_300,
};

const failures = [];

function read(path, label) {
    if (!existsSync(path)) {
        failures.push(
            `${label} is missing (${path}). Run \`pnpm build\` first.`,
        );
        return null;
    }
    return readFileSync(path, 'utf8');
}

const iife = read(iifePath, 'dist/iife.js');
const esm = read(esmPath, 'dist/index.js');

for (const [label, source] of [
    ['dist/iife.js', iife],
    ['dist/index.js', esm],
]) {
    if (source !== null && !CORE_RUNTIME.test(source)) {
        failures.push(
            `${label} never reads \`window.Triiiceratops.core\`, so it is ` +
                `bundling a second copy of core's utilities instead.`,
        );
    }
}

if (iife !== null) {
    // The chunked dist. Each lazy half must exist beside the entry, be fetched
    // by name from it, and be absent FROM it.
    const iifeChunks = importedChunks(iife);
    const chunkSources = new Map();
    for (const name of iifeChunks) {
        const chunk = read(join(packageRoot, 'dist', name), `dist/${name}`);
        if (chunk === null) continue;
        chunkSources.set(name, chunk);

        const marker = CHUNK_MARKERS[name];
        if (marker !== undefined) {
            if (!chunk.includes(marker)) {
                failures.push(
                    `dist/${name} does not contain "${marker}", so it is not ` +
                        `the chunk it is named for — the lazy split has moved.`,
                );
            }
            if (iife.includes(marker)) {
                failures.push(
                    `dist/iife.js contains "${marker}", which only dist/${name} ` +
                        `can have put there: that chunk has been inlined back ` +
                        `into the entry.`,
                );
            }
        }
        const ceiling = MAX_CHUNK_GZIP[name];
        if (ceiling !== undefined) {
            const size = gzipSync(Buffer.from(chunk), { level: 9 }).length;
            if (size > ceiling) {
                failures.push(
                    `dist/${name} is ${size} bytes gzip, over the ${ceiling} ` +
                        `ceiling. Check whether the terser pass in ` +
                        `vite.config.ts still runs over this build, then ` +
                        `whether the chunk has taken on code that belongs in ` +
                        `another one. If the growth is real and worth its ` +
                        `bytes, raise this ceiling deliberately.`,
                );
            }
        }
        // A chunk must resolve to nothing but itself: the same file is fetched
        // by a `<script>` page, which has no bundler to resolve an import and
        // no import map to name one with.
        const imports = chunk.match(IMPORT_STATEMENT) ?? [];
        if (imports.length > 0) {
            failures.push(
                `dist/${name} imports ${imports.join(', ')}: a lazy chunk is ` +
                    `\`import()\`ed straight from a <script> page, which can ` +
                    `resolve neither a bare specifier the ES build left ` +
                    `external nor a sibling chunk only a bundler would load.`,
            );
        }
    }

    for (const name of Object.keys(CHUNK_MARKERS)) {
        if (!iifeChunks.includes(name)) {
            failures.push(
                `dist/iife.js never imports dist/${name}, so nothing will ever ` +
                    `fetch it: either the lazy split has moved, or the chunk is ` +
                    `now inlined.`,
            );
        }
    }

    // One set of chunk files, serving both loaders, so the published tarball
    // carries each lazy half once — a per-format set would duplicate ~570 KB of
    // hls.js that no runtime ever loads twice. The two entries must therefore
    // name the same files, not merely each name some: every check above reads
    // the chunks its own entry names and so passes over either layout.
    const esmChunks = esm === null ? [] : importedChunks(esm);
    if (esm !== null) {
        const onlyEsm = esmChunks.filter((name) => !iifeChunks.includes(name));
        const onlyIife = iifeChunks.filter((name) => !esmChunks.includes(name));
        if (onlyEsm.length > 0 || onlyIife.length > 0) {
            failures.push(
                `The entries do not share one set of lazy chunks: ` +
                    `${onlyEsm.length ? `dist/index.js alone imports ${onlyEsm.join(', ')}. ` : ''}` +
                    `${onlyIife.length ? `dist/iife.js alone imports ${onlyIife.join(', ')}. ` : ''}` +
                    `Each half of the split then ships twice. The ES build ` +
                    `emits the chunks under the fixed names in ` +
                    `\`LAZY_CHUNKS\`, which is what the IIFE fetches by.`,
            );
        }
    }

    // Nothing in `dist` may go unaccounted for. Every `.js` there is an entry or
    // a chunk an entry imports, all inspected above. A file matching neither is
    // an artifact that ships and that this script has never opened, which is the
    // one thing a gate must not allow — a hashed chunk left over from an ES
    // build whose `chunkFileNames` stopped applying lands here.
    const accounted = new Set([
        'iife.js',
        ...iifeChunks,
        'index.js',
        ...esmChunks,
    ]);
    for (const name of readdirSync(join(packageRoot, 'dist'))) {
        if (name.endsWith('.js') && !accounted.has(name)) {
            failures.push(
                `dist/${name} is an artifact no entry imports and this gate ` +
                    `never inspects. Either it is a stale build product that ` +
                    `should not ship, or the entry that fetches it does so in a ` +
                    `shape \`importedChunks\` cannot see.`,
            );
        }
    }

    // The resolver the rewritten `import()` calls. Without it the specifiers
    // above resolve against the PAGE rather than against the plugin's own
    // script URL, and every chunk 404s on any page not served from the dist
    // directory's own path.
    if (!iife.includes('document.currentScript')) {
        failures.push(
            `dist/iife.js never reads \`document.currentScript\`, so it cannot ` +
                `resolve its chunks against its own script URL.`,
        );
    }

    const gzip = gzipSync(Buffer.from(iife), { level: 9 }).length;
    if (gzip > MAX_IIFE_GZIP) {
        failures.push(
            `dist/iife.js is ${gzip} bytes gzip, over the ${MAX_IIFE_GZIP} ceiling. ` +
                `Check, in rough order of how much they would move it: whether a ` +
                `lazy chunk has been folded back into the entry (the markers ` +
                `above catch that outright), whether an import has bypassed the ` +
                `runtime forwarders and pulled in a second copy of core's utilities, and ` +
                `whether eager code has ` +
                `grown that belongs behind a chunk. If the growth is real and ` +
                `worth its bytes, raise this ceiling deliberately and re-check ` +
                `the pair budget in scripts/size-check.mjs.`,
        );
    } else if (failures.length === 0) {
        console.log(
            `check-shared-runtime: dist/iife.js ${gzip} bytes gzip ` +
                `(ceiling ${MAX_IIFE_GZIP}), core's utilities read off the ` +
                `namespace.`,
        );
    }
}

if (failures.length > 0) {
    console.error('check-shared-runtime FAILED:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
}
