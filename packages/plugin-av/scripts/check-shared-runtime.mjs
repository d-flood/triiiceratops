#!/usr/bin/env node
// Shared-runtime and chunked-dist gate.
//
// This plugin's IIFE bundles none of core's own utilities (see vite.config.ts):
// it reads them off `window.Triiiceratops.core`. That saving is invisible in
// source and easy to lose — a stray import that defeats the external, a config
// edit, a Vite upgrade that stops honouring `rollupOptions.output.globals` — and
// it would be lost silently, because a bundle carrying its own copy works
// perfectly well. So the built artifacts are inspected here, after the build,
// the way core's own `check:element-artifact` inspects its element bundle.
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
// Reading the namespace has a quiet failure mode: a new `import { … } from
// 'triiiceratops'` anywhere in the IIFE's graph builds clean and passes every
// unit test — unit tests import the real module — and then throws in the
// browser. Every name the artifacts read off `window.Triiiceratops.core` must be
// published by core AND listed in the plugin's own `REQUIRED_CORE_UTILS`, or an
// old core throws from module scope with no diagnostic ahead of it.
//
// To verify this gate once: drop `chunkedIife()` out of the IIFE build's plugin
// list, or drop `chunkFileNames` out of the ES build's output options so the
// chunks come out hashed. For the core-utils half, add
// `import { normalizeColor } from 'triiiceratops'` to `src/iife.ts` and call it:
// the gate then names `normalizeColor`.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iifePath = join(packageRoot, 'dist', 'iife.js');
const esmPath = join(packageRoot, 'dist', 'index.js');
const sharedCoreUtilsPath = resolve(
    packageRoot,
    '..',
    'core',
    'src',
    'lib',
    'shared-core-utils.ts',
);
const gateSourcePath = join(packageRoot, 'src', 'sharedRuntimeGate.ts');

/**
 * The utility names core publishes on `window.Triiiceratops.core`, read out of
 * the `SHARED_CORE_UTILS` object literal in core's source.
 *
 * The source is the authority: the list is written by hand, minification renames
 * no property key, and reporting against the source means reporting against the
 * list a reviewer can edit.
 */
function publishedCoreUtils() {
    const source = read(sharedCoreUtilsPath, 'core shared-core-utils.ts');
    if (source === null) return null;

    const block = /SHARED_CORE_UTILS[^=]*=\s*\{([\s\S]*?)\n\};/.exec(source);
    if (!block) {
        failures.push(
            `Could not find the \`SHARED_CORE_UTILS\` object literal in ` +
                `${sharedCoreUtilsPath}: the core-utils gate has nothing to ` +
                `compare against.`,
        );
        return null;
    }

    const names = new Set(
        [...block[1].matchAll(/^\s{4}([A-Za-z_$][\w$]*)\s*[,:]/gm)].map(
            (match) => match[1],
        ),
    );
    if (names.size === 0) {
        failures.push(
            `Parsed no utility names out of ${sharedCoreUtilsPath}: the ` +
                `core-utils gate has nothing to compare against.`,
        );
        return null;
    }
    return names;
}

/**
 * The names the plugin's own skew gate checks for at load, read out of
 * `REQUIRED_CORE_UTILS` in `src/sharedRuntimeGate.ts`.
 *
 * Core publishing a utility is only half of what makes reading it safe: the gate
 * that runs ahead of the bundle body has to know to look for it, or a core too
 * old to publish it fails with `is not a function` from module scope instead of
 * the named diagnostic. So the built artifacts are held to both lists.
 */
function requiredCoreUtils() {
    const source = read(gateSourcePath, 'src/sharedRuntimeGate.ts');
    if (source === null) return null;

    const block = /REQUIRED_CORE_UTILS[^=]*=\s*\[([\s\S]*?)\];/.exec(source);
    if (!block) {
        failures.push(
            `Could not find the \`REQUIRED_CORE_UTILS\` array in ` +
                `${gateSourcePath}: the core-utils gate cannot tell whether the ` +
                `skew gate covers what the bundle reads.`,
        );
        return null;
    }

    const names = new Set(
        [...block[1].matchAll(/["']([^"']+)["']/g)].map((match) => match[1]),
    );
    if (names.size === 0) {
        failures.push(
            `Parsed no utility names out of \`REQUIRED_CORE_UTILS\` in ` +
                `${gateSourcePath}: the core-utils gate has nothing to compare ` +
                `against.`,
        );
        return null;
    }
    return names;
}

/**
 * The locals in a built artifact that hold one member of the
 * `window.Triiiceratops` namespace.
 *
 * Three ways in, because minification renames every one of them:
 *
 * - the IIFE's parameter. `output.globals` passes the namespace as an argument,
 *   so the binding is positional: the parameter name is read by matching the
 *   `.core` argument at the call site against the parameter list.
 *   Both wrapper shapes are accepted (`function(a,b,c){…}` and `(a,b,c)=>{…}`)
 *   and an argument may be parenthesised. Both CALL shapes are accepted too:
 *   rollup writes `(function(…){…})(…)`, and the terser pass rewrites it to the
 *   shorter `!function(…){…}(…)` — the parentheses move from around the
 *   function to a leading unary operator. Missing that second shape does not
 *   fail loudly; it silently resolves no parameter, and the names read off it
 *   stop being checked at all.
 * - an `x = <obj>.core` binding, whether it is a `const`/`let`/`var`
 *   declarator, a later declarator in a comma chain, or a bare assignment. The
 *   comma chain is not hypothetical: `output.intro`'s skew gate holds the
 *   namespace this way, and the minifier folds its binding into one. It is
 *   also the only way a CHUNK could hold the namespace, since chunks are
 *   built with nothing external and have no globals wiring, so they would have
 *   to reach for `window.Triiiceratops` in source.
 * - an alias of either: rollup's ESM-interop wrapper (`const r = _interop(x)`)
 *   is what the bundled modules actually dereference, and a plain
 *   `const y = x` would do the same job. The wrapper is a single-use function
 *   declaration, which the terser pass inlines into its one call site, leaving
 *   `const r = function(e){…}(x)` — the same alias with a whole function body
 *   where the name was. `inlinedWrapperAliases` reads that shape.
 *
 * `ASSIGNED` deliberately forbids `,` `;` and a second `=` between the name and
 * `.core`, so that in `var a=1,b=x.core` it binds `b` and
 * not `a`; the lookbehind keeps it off `obj.prop = …`.
 */
const ASSIGNED = String.raw`(?<![.\w$])([A-Za-z_$][\w$]*)\s*(?<![=!<>+\-*/%&|^])=(?![=>])\s*`;

/**
 * A minified local, safe to interpolate into a pattern.
 *
 * `$` is legal in an identifier and is the end-of-input anchor in a pattern, so
 * a name the minifier spelled `$e` silently matches nothing at all — and a gate
 * that resolves no locals resolves no names, which is the shape of a pass.
 */
function escapeLocal(local) {
    return local.replace(/\$/g, String.raw`\$`);
}

/**
 * The names bound by `X = <function expression>(<local>)`.
 *
 * No bounded regex can step over the inlined wrapper's body to reach `X`, so
 * the body is stepped over by counting braces backwards from the call and the
 * assignment is read off what precedes it.
 *
 * Counting braces over minified source can be misled by one inside a string or
 * a regex literal. That finds the wrong opening brace and then no assignment,
 * so this can only FAIL to report an alias, never invent one — and a resolution
 * that has stopped working altogether is what the caller's no-locals check is
 * for.
 */
function inlinedWrapperAliases(source, local) {
    const names = [];
    const call = new RegExp(
        String.raw`\}\s*\(\s*${escapeLocal(local)}\s*\)(?![\w$.([])`,
        'g',
    );
    for (const match of source.matchAll(call)) {
        let depth = 0;
        let index = match.index;
        for (; index >= 0; index--) {
            if (source[index] === '}') depth += 1;
            else if (source[index] === '{' && --depth === 0) break;
        }
        if (index < 0) continue;
        const opening = new RegExp(
            ASSIGNED +
                String.raw`(?:function\s*)?\(?[\w$,\s]*\)?\s*(?:=>\s*)?$`,
        ).exec(source.slice(Math.max(0, index - 200), index));
        if (opening) names.push(opening[1]);
    }
    return names;
}

function runtimeLocals(source, member) {
    const locals = new Set();

    const call = /\}\s*\)?\s*\(((?:[^()]|\([^()]*\))*)\)\s*;?\s*$/.exec(source);
    const head = /^[!+~-]?\(?(?:function\s*)?\(([^)]*)\)/.exec(source);
    if (call && head) {
        const params = head[1].split(',').map((name) => name.trim());
        call[1].split(',').forEach((argument, index) => {
            if (
                new RegExp(String.raw`\.${member}\s*\)*\s*$`).test(argument) &&
                /^[A-Za-z_$][\w$]*$/.test(params[index] ?? '')
            ) {
                locals.add(params[index]);
            }
        });
    }

    for (const match of source.matchAll(
        new RegExp(ASSIGNED + String.raw`[^;,=]*?\.${member}\b`, 'g'),
    )) {
        locals.add(match[1]);
    }

    // Alias fixpoint. Bounded by the number of locals, which is finite.
    //
    // Name-dependent, and knowingly so: the alias pattern is anchored on the
    // local's own name, so a one-character minified local (`e`) would match
    // unrelated `const x=e;` bindings and flood the set with names that never
    // held the namespace. That direction is a noisy FALSE POSITIVE — extra
    // names reported as unpublished — which a reader can see and dismiss, never
    // a build that references an unpublished name and passes. It is the
    // safe direction for this gate to be wrong in, so it is left alone.
    for (let added = true; added; ) {
        added = false;
        for (const local of [...locals]) {
            // No terminator is required after the alias: a trailing `,`/`;` is
            // only the minified shape, and end-of-line or `)` is just as valid.
            const alias = new RegExp(
                ASSIGNED +
                    String.raw`(?:[A-Za-z_$][\w$]*\s*\(\s*)?${escapeLocal(local)}\s*\)?(?![\w$.([])`,
                'g',
            );
            for (const match of source.matchAll(alias)) {
                if (!locals.has(match[1])) {
                    locals.add(match[1]);
                    added = true;
                }
            }
            for (const name of inlinedWrapperAliases(source, local)) {
                if (!locals.has(name)) {
                    locals.add(name);
                    added = true;
                }
            }
        }
    }

    return locals;
}

/**
 * Every name an artifact reads off one of those locals.
 *
 * Four access shapes: `x.next`, `x?.next`, `x["next"]` and ``x[`next`]`` — the
 * computed forms because a bundler is free to emit either quoting, and the
 * template literal because leaving it out would be a one-character gap in a form
 * already deliberately supported.
 */
const ACCESS = String.raw`\??\.\s*([A-Za-z_$][\w$]*)|\?\.\s*\[\s*["'\`]([^"'\`]+)["'\`]\s*\]|\[\s*["'\`]([^"'\`]+)["'\`]\s*\]`;

function referencedNames(source, member) {
    const referenced = new Set();
    const record = (match) => {
        for (const group of match.slice(1)) if (group) referenced.add(group);
    };
    for (const local of runtimeLocals(source, member)) {
        // A lookbehind rather than `\b`: `\b` needs a word character on one side
        // of the boundary, and a local named `$e` has none.
        //
        // The second lookbehind is the regex-literal exclusion. A minified local
        // can be a single letter that is also a regex flag, so `/<pattern>/i`
        // ends in something shaped exactly like a local and `/…/i.test(x)` would
        // read as a name `test`. It is anchored on a whole literal —
        // slash, a body with no unescaped slash and no whitespace, slash, then a
        // flag run — rather than on a bare `/`, because excluding any preceding
        // slash would also discard a genuine `a/e.next()` and that is a false
        // NEGATIVE: an unpublished name the build then ships (see the safe
        // direction argued in `runtimeLocals`).
        const access = new RegExp(
            String.raw`(?<![\w$.])(?<!\/(?:[^\/\\\n\s]|\\.){1,200}\/[a-z]{0,4})` +
                String.raw`${escapeLocal(local)}\s*(?:${ACCESS})`,
            'g',
        );
        for (const match of source.matchAll(access)) record(match);
        // `const { a, b } = <local>` reaches the same names without a
        // member expression ever appearing.
        const destructured = new RegExp(
            String.raw`(?:const|let|var)\s*\{([^}]*)\}\s*=\s*${escapeLocal(local)}(?![\w$])`,
            'g',
        );
        for (const match of source.matchAll(destructured)) {
            for (const entry of match[1].split(',')) {
                const name = /^\s*([A-Za-z_$][\w$]*)/.exec(entry);
                if (name) referenced.add(name[1]);
            }
        }
    }
    // A chunk has no local to resolve at all: with no globals wiring it reads
    // the name straight off the namespace, `…core.name()`.
    for (const match of source.matchAll(
        new RegExp(String.raw`\.${member}\s*(?:${ACCESS})`, 'g'),
    )) {
        record(match);
    }

    // Rollup's interop wrapper defines these on the namespace object itself;
    // core does not publish them.
    referenced.delete('default');
    return referenced;
}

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
 * name, and still read by the core-utils gate — it just has no inlining marker of
 * its own until one is added.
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

/** Where the IIFE must read core's utilities from, per `output.globals`. */
const CORE_GLOBAL = /Triiiceratops\?\.core(?![A-Za-z0-9_$])/;

/**
 * Gzip ceiling for the IIFE entry, in bytes.
 *
 * A ratchet a few bytes above the recorded actual, not a budget to spend: it is
 * set from a measurement and moved only by a change that is worth its bytes.
 * Re-derive the actual with `pnpm build`, then gzip `dist/iife.js` at level 9 —
 * the same level this script uses — which currently reads **15,616**. The head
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
 * - the version-skew gate's diagnostics, and the curator-facing degradation
 *   warnings. One cause line each: what failed, the names or URL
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
const MAX_IIFE_GZIP = 15_646;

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

if (iife !== null) {
    if (!CORE_GLOBAL.test(iife)) {
        failures.push(
            `dist/iife.js never reads \`window.Triiiceratops?.core\`, so it is ` +
                `bundling a second copy of core's utilities instead.`,
        );
    }

    // The version-skew gate (src/sharedRuntimeGate.ts) is emitted through
    // `output.intro`, which is easy to lose to a config edit and invisible in
    // source. Without it the bundle throws a bare ReferenceError/TypeError on a
    // page whose core is absent or too old, ahead of any registration.
    if (!iife.includes('@triiiceratops/plugin-av did not register')) {
        failures.push(
            `dist/iife.js carries no shared-runtime skew gate: a page loading it ` +
                `without a compatible core would throw instead of reporting why.`,
        );
    }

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

    // The core-utils gate. Every artifact that runs in the page runs against the
    // same globals object. `window.Triiiceratops.core` is curated, so a module
    // that imports another function from `triiiceratops` builds
    // clean, passes every unit test — unit tests import the REAL module, not the
    // curated object the browser gets — registers, and then dies with
    // "is not a function". Both lists have to hold: core must publish the name,
    // and the skew gate must require it, or an OLD core produces the same throw
    // from module scope with no diagnostic ahead of it.
    const publishedUtils = publishedCoreUtils();
    const requiredUtils = requiredCoreUtils();
    if (publishedUtils !== null && requiredUtils !== null) {
        const artifacts = ['iife.js', ...iifeChunks];
        if (runtimeLocals(iife, 'core').size === 0) {
            failures.push(
                `Found no local holding window.Triiiceratops.core in ` +
                    `dist/iife.js, so the core-utils gate inspected nothing ` +
                    `there. The minifier has emitted a binding shape ` +
                    `\`runtimeLocals\` does not recognise — widen it rather ` +
                    `than trusting this run.`,
            );
        }
        for (const name of artifacts) {
            const artifact = name === 'iife.js' ? iife : chunkSources.get(name);
            if (artifact === undefined) continue;

            const utils = [...referencedNames(artifact, 'core')].sort();
            const unpublished = utils.filter(
                (util) => !publishedUtils.has(util),
            );
            const ungated = utils.filter(
                (util) => publishedUtils.has(util) && !requiredUtils.has(util),
            );
            if (unpublished.length > 0) {
                failures.push(
                    `dist/${name} reads ${unpublished.map((util) => `\`${util}\``).join(', ')} ` +
                        `off window.Triiiceratops.core, which core does not publish: ` +
                        `this throws "is not a function" in a browser, and no unit ` +
                        `test can see it. Either stop importing it from ` +
                        `\`triiiceratops\` in the IIFE's graph, or add it to ` +
                        `SHARED_CORE_UTILS in packages/core/src/lib/` +
                        `shared-core-utils.ts and accept the core size ratchet.`,
                );
            }
            if (ungated.length > 0) {
                failures.push(
                    `dist/${name} reads ${ungated.map((util) => `\`${util}\``).join(', ')} ` +
                        `off window.Triiiceratops.core without REQUIRED_CORE_UTILS ` +
                        `in src/sharedRuntimeGate.ts listing them: against an ` +
                        `older core the skew gate would pass and the bundle would ` +
                        `then throw "is not a function" from module scope with ` +
                        `nothing to say why. Add them to REQUIRED_CORE_UTILS.`,
                );
            }
        }
        if (failures.length === 0) {
            console.log(
                `check-shared-runtime: ${artifacts.length} artifacts read only ` +
                    `core utilities that core publishes (${publishedUtils.size} ` +
                    `available) and that the skew gate requires ` +
                    `(${requiredUtils.size} listed).`,
            );
        }
    }

    const gzip = gzipSync(Buffer.from(iife), { level: 9 }).length;
    if (gzip > MAX_IIFE_GZIP) {
        failures.push(
            `dist/iife.js is ${gzip} bytes gzip, over the ${MAX_IIFE_GZIP} ceiling. ` +
                `Check, in rough order of how much they would move it: whether a ` +
                `lazy chunk has been folded back into the entry (the markers ` +
                `above catch that outright), whether an import has defeated the ` +
                `external and pulled in a second copy of core's utilities, and ` +
                `whether eager code has ` +
                `grown that belongs behind a chunk. If the growth is real and ` +
                `worth its bytes, raise this ceiling deliberately and re-check ` +
                `the pair budget in scripts/size-check.mjs.`,
        );
    } else if (failures.length === 0) {
        console.log(
            `check-shared-runtime: dist/iife.js ${gzip} bytes gzip ` +
                `(ceiling ${MAX_IIFE_GZIP}), core's utilities read off the ` +
                `namespace, skew gate present.`,
        );
    }
}

if (failures.length > 0) {
    console.error('check-shared-runtime FAILED:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
}
