/**
 * The IIFE's **version-skew gate**: the check that runs before any of this
 * plugin's code does.
 *
 * The IIFE reads core's curated utilities off `window.Triiiceratops.core`
 * instead of bundling them (see `vite.config.ts`). The IIFE's arguments capture
 * that member when the script evaluates, so a page with no core, or a core too
 * old to publish a utility, would fail with a bare `ReferenceError` or
 * `TypeError` long before `definePlugin`'s activation-time negotiation could
 * refuse it, and the host's `plugins.get('@triiiceratops/plugin-av')` would come
 * back `undefined` with nothing to explain why.
 *
 * So the gate is emitted AHEAD of the bundle body, as
 * `rollupOptions.output.intro` — the one position that is inside the IIFE (so it
 * can `return`) and before the first module statement. It names the actual cause
 * and returns without registering. The global is mapped through optional
 * chaining for the same reason: the IIFE's ARGUMENTS are evaluated before its
 * body, so a bare `Triiiceratops.core` there throws before the gate can run.
 *
 * The gate covers "core is absent, or publishes too few utilities". The matching
 * "core publishes no utilities at all" case is negotiated normally, by the
 * `shared-core-utils` capability this plugin requires — see `plugin.ts`.
 */

import { PLUGIN_META } from './identity';

/**
 * The `window.Triiiceratops.core` utilities this IIFE validates before loading.
 */
export const REQUIRED_CORE_UTILS: readonly string[] = [
    'companionPaintable',
    'formatMediaTime',
    'getContainerType',
    'getPaintingAnnotations',
    'isImageBody',
    'isUnsupportedCanvasFor',
    'paintingBodyAlternatives',
    'parseIiifTime',
];

/*
    The two refusals, as a shared prefix and pointer plus one cause line each.
    A cause line names what is missing and, where a list exists, the names in it;
    the reasoning behind the arrangement lives in the docs the pointer names, not
    in bytes on every page.

    The skew case carries `SKEW_REMEDY`; the absent-core case carries its own
    remedy instead, since nothing there is out of step.

    Wording constraint: no message may contain `<token>.<Identifier>` where
    `<token>` could be a minified local bound to the namespace.
    `check-shared-runtime.mjs` scans the built text for `<local>.<Name>`
    without excluding string literals, and the minifier is free to name one of
    this bundle's own locals after a short English word — "…BEFORE it. Load
    triiiceratops-element…" once read as a name `Load` off the namespace and
    failed the build. `window.Triiiceratops` in `ABSENT_CAUSE` is
    that same shape and safe: the scan only builds an access pattern for locals
    it saw bound to the namespace, and `window` is never one of them.
*/

const REFUSAL = '[triiiceratops] @triiiceratops/plugin-av did not register: ';

const SEE_DOCS = `. See ${PLUGIN_META.docs}`;

const ABSENT_CAUSE =
    'no window.Triiiceratops; load triiiceratops-element.iife.js first';

const MISSING_UTILS_CAUSE = '. Missing core utilities: ';

const SKEW_REMEDY = '; load matching versions of core and this plugin';

/**
 * The gate, as JavaScript source, for `rollupOptions.output.intro`.
 *
 * Source rather than an imported function because it has to run before the
 * module graph it protects — there is nothing to import from yet. Plain ES2022
 * with `var` bindings under a `__triAv` prefix, so it cannot collide with
 * rollup's own deconflicted names.
 */
export function sharedRuntimeGateSource(): string {
    const literal = (value: unknown): string => JSON.stringify(value);

    return `
var __triAvNs = typeof window === 'undefined' ? undefined : window.Triiiceratops;
var __triAvWhy = ${literal(REFUSAL)};
var __triAvSee = ${literal(SEE_DOCS)};
var __triAvSkew = ${literal(SKEW_REMEDY)};
if (!__triAvNs) {
    // triiiceratops-console-allow: see lint-allowlist.md — the last-resort
    // diagnostic of a bundle with no core to report through.
    console.error(__triAvWhy + ${literal(ABSENT_CAUSE)} + __triAvSee);
    return;
}
var __triAvCoreId = 'core ' + (__triAvNs.coreVersion || '(unknown version)');
var __triAvCore = __triAvNs.core || {};
var __triAvMissingCore = ${literal(REQUIRED_CORE_UTILS)}
    .filter(function (name) { return typeof __triAvCore[name] !== 'function'; });
if (__triAvMissingCore.length > 0) {
    // triiiceratops-console-allow: see lint-allowlist.md — same last-resort
    // diagnostic, for a core that publishes no curated utilities to read.
    console.error(
        __triAvWhy +
            __triAvCoreId +
            ${literal(MISSING_UTILS_CAUSE)} +
            __triAvMissingCore.join(', ') +
            __triAvSkew +
            __triAvSee,
    );
    return;
}
`;
}
