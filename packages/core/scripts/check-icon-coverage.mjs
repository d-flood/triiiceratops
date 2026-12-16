/**
 * Guard: the generated icon table is SPARSE, and a hole in it is invisible.
 *
 * `icon()` in `src/lib/dom.ts` resolves a glyph with
 * `icons[weight]?.[name] ?? icons.regular[name]`.
 * The dynamic index is what lets the table drop the 100+ entries nothing renders
 * — no bundler can tree-shake a table indexed by a runtime string — and it is
 * also what makes a missing entry silent: an absent weight degrades to the
 * regular glyph, and an absent NAME renders a `<path>` with no `d`, i.e. an
 * empty square. Neither is a build error, a type error, or a byte-count change
 * anyone would notice.
 *
 * So this re-derives, from the source, every (name, weight) pair the core views
 * actually render, and asserts each one resolves in
 * `src/lib/generated/icons.ts`. It runs at the head of `build:element`, before
 * the bundles are produced.
 *
 * It also asserts the reverse — that nothing in the table goes unrendered —
 * because the same dynamic index that makes a hole silent makes a surplus entry
 * unshakeable: it ships in every element bundle whether or not anyone asks for
 * it. The two directions together mean the manifest equals what the views
 * render.
 *
 * Four things keep it from passing vacuously:
 *
 *   1. It must find `icon(…)` calls at all. A scan that matched nothing — a
 *      moved views directory, a renamed helper — fails instead of reporting
 *      "0 missing".
 *   2. A dynamic name must be resolvable to at least one glyph literal in its
 *      own file. The guard requires EVERY manifest name that appears as a
 *      literal anywhere in such a file, so it over-approximates rather than
 *      guessing the branch taken.
 *   3. `PanelStack.ts` is the one dynamic name whose candidates are not in its
 *      own file: it renders each panel descriptor's `iconName`, from a table
 *      built elsewhere. Those resolve instead to every glyph literal assigned to
 *      an `iconName` field under the scanned root — the same over-approximation,
 *      widened to the seam. An empty candidate set (a renamed field, a moved
 *      table) fails rather than passing quietly.
 *   4. A dynamic `weight` is a hard failure, full stop. A computed weight could
 *      ask for one this file cannot predict, which is precisely the case
 *      sparseness cannot survive.
 *
 * Run directly: `node ./scripts/check-icon-coverage.mjs`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { CORE_ICONS, ICON_WEIGHTS, KNOWN_ICON_NAMES } from './icons.config.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreRoot = path.resolve(here, '..');
const repoRoot = path.resolve(coreRoot, '..', '..');

/**
 * Source tree whose `icon(…)` calls resolve through core's generated table.
 * The library tree only: the playground carries its own glyph
 * table and renders it through `DemoIcon`, so counting its usages here would
 * hold demo-only chrome against the manifest in both directions.
 */
const ROOTS = [path.join(coreRoot, 'src', 'lib')];

const GENERATED = path.join(coreRoot, 'src', 'lib', 'generated', 'icons.ts');

const rel = (p) => path.relative(repoRoot, p);

const problems = [];

/* ------------------------------------------------------------------ sources */

function collectSourceFiles(dir) {
    const found = [];
    for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) {
            found.push(...collectSourceFiles(full));
        } else if (
            entry.endsWith('.ts') &&
            !entry.endsWith('.test.ts') &&
            full.includes(`${path.sep}views${path.sep}`)
        ) {
            found.push(full);
        }
    }
    return found;
}

/**
 * Blank out comments, preserving every offset and line break so the scanners
 * below can still slice the original positions. Doc comments quote `icon(…)`
 * calls as prose — a scan that read them would demand glyphs no one renders.
 */
function stripComments(text) {
    const blank = (m) => m.replace(/[^\n]/g, ' ');
    return text
        .replace(/\/\*[\s\S]*?\*\//g, blank)
        .replace(
            /(^|[^:\w])\/\/[^\n]*/g,
            (m, lead) => lead + blank(m.slice(lead.length)),
        );
}

const sources = [];
for (const root of ROOTS) {
    if (!existsSync(root)) {
        problems.push(`source root ${rel(root)} does not exist.`);
        continue;
    }
    for (const file of collectSourceFiles(root)) {
        sources.push({
            file,
            text: stripComments(readFileSync(file, 'utf8')),
        });
    }
}

/* ----------------------------------------------------------- required pairs */

const knownNames = new Set(KNOWN_ICON_NAMES);

/**
 * Glyph names a panel descriptor hands to `PanelStack.ts`. The field is typed
 * `IconName`, so the type checker already pins the domain; what the guard adds
 * is the WEIGHT the section header renders them at, which no type can see.
 */
const descriptorNames = new Set();
for (const { text } of sources) {
    for (const match of text.matchAll(
        /\biconName\s*:\s*'([A-Za-z]+)'|\biconName\s*:\s*"([A-Za-z]+)"/g,
    )) {
        const value = match[1] ?? match[2];
        if (knownNames.has(value)) descriptorNames.add(value);
    }
}

const required = new Map(); // name -> Set<weight>

function require_(name, weight, where) {
    if (!required.has(name)) required.set(name, new Map());
    const weights = required.get(name);
    if (!weights.has(weight)) weights.set(weight, new Set());
    weights.get(weight).add(where);
}

/** Manifest glyph names appearing as string literals anywhere in a file. */
function literalNamesIn(text) {
    const found = new Set();
    for (const match of text.matchAll(/'([A-Za-z]+)'|"([A-Za-z]+)"/g)) {
        const value = match[1] ?? match[2];
        if (knownNames.has(value)) found.add(value);
    }
    return found;
}

let usages = 0;

/** Read the balanced argument text of `icon(...)` calls in a TS view file. */
function iconCalls(text) {
    const calls = [];
    const re = /(?<![.\w$])icon\s*\(/g;
    for (const match of text.matchAll(re)) {
        let i = match.index + match[0].length;
        let depth = 1;
        let quote = null;
        const start = i;
        for (; i < text.length && depth > 0; i++) {
            const ch = text[i];
            if (quote) {
                if (ch === '\\') {
                    i++;
                    continue;
                }
                if (ch === quote) quote = null;
                continue;
            }
            if (ch === '"' || ch === "'" || ch === '`') quote = ch;
            else if (ch === '(') depth++;
            else if (ch === ')') depth--;
        }
        if (depth === 0) {
            calls.push(text.slice(start, i - 1));
        }
    }
    return calls;
}

/** Split the first two top-level comma-separated args of `icon(nameArg, optsArg)`. */
function splitFirstArg(argsText) {
    let depth = 0;
    let quote = null;
    for (let i = 0; i < argsText.length; i++) {
        const ch = argsText[i];
        if (quote) {
            if (ch === '\\') {
                i++;
                continue;
            }
            if (ch === quote) quote = null;
            continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') quote = ch;
        else if (ch === '(' || ch === '{' || ch === '[') depth++;
        else if (ch === ')' || ch === '}' || ch === ']') depth--;
        else if (ch === ',' && depth === 0) {
            return [argsText.slice(0, i).trim(), argsText.slice(i + 1).trim()];
        }
    }
    return [argsText.trim(), ''];
}

for (const { file, text } of sources) {
    const where = rel(file);
    for (const argsText of iconCalls(text)) {
        usages++;
        const [nameArg, optsArg] = splitFirstArg(argsText);
        const weightMatch = optsArg.match(
            /\bweight\s*:\s*(?:'([^']*)'|"([^"]*)")/,
        );
        if (!weightMatch && /\bweight\b/.test(optsArg)) {
            problems.push(
                `${where}: icon(…, { weight }) has a dynamic weight. The generated ` +
                    `table is sparse, so a computed weight can silently fall back to ` +
                    `the regular glyph. Use a literal weight.`,
            );
            continue;
        }
        const weight = weightMatch
            ? (weightMatch[1] ?? weightMatch[2])
            : 'regular';
        if (!ICON_WEIGHTS.includes(weight)) {
            problems.push(
                `${where}: icon(..., { weight: '${weight}' }) is not one of ${ICON_WEIGHTS.join(', ')}.`,
            );
            continue;
        }
        const litName = nameArg.match(/^'([A-Za-z]+)'$|^"([A-Za-z]+)"$/);
        let names;
        if (litName) {
            names = [litName[1] ?? litName[2]];
        } else if (
            file.endsWith(`${path.sep}PanelStack.ts`) &&
            /\bname\b|\biconName\b/.test(nameArg)
        ) {
            names = [...descriptorNames];
        } else {
            names = [...literalNamesIn(text)];
        }
        if (names.length === 0) {
            problems.push(
                `${where}: icon(${nameArg}, …) has a dynamic name and no glyph-name ` +
                    `literal to resolve it from, so the guard cannot tell which glyphs ` +
                    `it renders. Keep the candidate names as literals.`,
            );
            continue;
        }
        for (const name of names) require_(name, weight, where);
    }
}

if (usages === 0) {
    problems.push(
        `no icon(…) calls found under ${ROOTS.map(rel).join(', ')}; ` +
            `the guard would pass vacuously.`,
    );
}

/* ---------------------------------------------------------- resolve against */

if (!existsSync(GENERATED)) {
    problems.push(
        `${rel(GENERATED)} is missing — run \`pnpm gen:icons\` before this guard.`,
    );
}

let icons = null;
if (existsSync(GENERATED)) {
    ({ icons } = await import(pathToFileURL(GENERATED).href));
}

if (icons) {
    for (const [name, weights] of [...required].sort()) {
        for (const [weight, where] of [...weights].sort()) {
            if (typeof icons[weight]?.[name] === 'string') continue;
            const declared = CORE_ICONS[name];
            const hint =
                declared === undefined
                    ? `add "${name}" to CORE_ICONS in scripts/icons.config.ts`
                    : `add "${weight}" to CORE_ICONS.${name} in scripts/icons.config.ts`;
            problems.push(
                `missing glyph ${name} (${weight}), rendered by ${[...where].sort().join(', ')} — ${hint}.`,
            );
        }
    }
}

/* ------------------------------------------------- and nothing left over */

/*
 * The reverse direction, in two checks. The pair-level one skips `regular`
 * because the generator emits it for EVERY manifest glyph — it is the weight
 * `icon()` falls back to, so a glyph rendered only at `bold` still has an
 * unasked-for regular entry by design. Check 1 covers those glyphs by name, so
 * an entirely surplus glyph is still caught at whatever weights it was given.
 */
const scanned = ROOTS.map(rel).join(', ');

if (icons) {
    for (const name of Object.keys(icons.regular).sort()) {
        if (required.has(name)) continue;
        problems.push(
            `surplus glyph ${name}: generated, but nothing under ${scanned} ` +
                `renders it at any weight — remove "${name}" from CORE_ICONS in ` +
                `scripts/icons.config.ts.`,
        );
    }
    for (const weight of ICON_WEIGHTS) {
        if (weight === 'regular') continue;
        for (const name of Object.keys(icons[weight]).sort()) {
            const rendered = required.get(name);
            // A name rendered nowhere at all is check 1's to report, once.
            if (rendered === undefined || rendered.has(weight)) continue;
            problems.push(
                `surplus glyph ${name} (${weight}): generated, but nothing under ` +
                    `${scanned} renders it at that weight — remove "${weight}" from ` +
                    `CORE_ICONS.${name} in scripts/icons.config.ts.`,
            );
        }
    }
}

/* ---------------------------------------------------------------- reporting */

if (problems.length > 0) {
    console.error(
        'check-icon-coverage: the icon table and the chrome disagree\n',
    );
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
}

const pairs = [...required.values()].reduce((n, w) => n + w.size, 0);
const counts = ICON_WEIGHTS.map(
    (w) => `${w}: ${Object.keys(icons[w]).length}`,
).join(', ');
console.log(
    `check-icon-coverage: ${pairs} rendered (glyph, weight) pair(s) across ${usages} icon() call(s) ` +
        `resolve in the generated table (${counts}).`,
);
