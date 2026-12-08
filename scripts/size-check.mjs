#!/usr/bin/env node
// Shipped element and first-party plugin size gate against size-baseline.json.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';
import zlib from 'node:zlib';

import { svelteConsumerSizes } from './perf/lib.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const baselinePath = join(repoRoot, 'size-baseline.json');
const distDir = join(repoRoot, 'packages', 'core', 'dist');
const attributionPath = join(
    repoRoot,
    'packages/core/node_modules/.cache/triiiceratops/size-attribution.json',
);

/** Absolute byte slack allowed above the baseline, per artifact per metric. */
const SLACK = 512;

/**
 * The published element artifacts, in `packages/core/dist`. Both are built for
 * one floor, Chrome 111+, Firefox 113+, Safari 16.4+ (`es2022` JS), so their
 * figures are comparable.
 */
const ARTIFACTS = ['triiiceratops-element.iife.js', 'triiiceratops-element.js'];

/**
 * The first-party plugin IIFEs, under `packages/`. Core's own build runs this
 * gate before any plugin exists, so they are checked only once built, and
 * demanded by `--require-pair`, the full build's run.
 */
const PLUGIN_ARTIFACTS = [
    'plugin-annotation-editor',
    'plugin-av',
    'plugin-image-export',
    'plugin-image-manipulation',
    'plugin-pdf-export',
].map((name) => `${name}/dist/iife.js`);

/** Core + AV pair must stay under TIFY's measured gzip size. */
const COMPETITIVE_BUDGET = {
    competitor: 'TIFY',
    gzip: 141467,
    parts: [
        join(distDir, 'triiiceratops-element.iife.js'),
        join(repoRoot, 'packages', 'plugin-av', 'dist', 'iife.js'),
    ],
};

const METRICS = ['raw', 'gzip', 'brotli'];

const update = process.argv.includes('--update');
const requirePair = process.argv.includes('--require-pair');

function measure(filePath) {
    const input = readFileSync(filePath);
    return {
        raw: input.length,
        gzip: zlib.gzipSync(input, { level: 9 }).length,
        brotli: zlib.brotliCompressSync(input, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
        }).length,
    };
}

const current = {};
const missing = [];
for (const name of ARTIFACTS) {
    const filePath = join(distDir, name);
    if (!existsSync(filePath)) {
        missing.push(relative(repoRoot, filePath));
        continue;
    }
    current[name] = measure(filePath);
}

if (missing.length > 0) {
    console.error(
        `size-check: element artifact(s) missing: ${missing.join(', ')}.\n` +
            `Run \`pnpm build:element\` first.`,
    );
    process.exit(1);
}

const unbuiltPlugins = [];
for (const name of PLUGIN_ARTIFACTS) {
    const filePath = join(repoRoot, 'packages', name);
    if (existsSync(filePath)) current[name] = measure(filePath);
    else unbuiltPlugins.push(name);
}

if (unbuiltPlugins.length > 0 && (update || requirePair)) {
    console.error(
        `size-check: plugin artifact(s) missing: ${unbuiltPlugins.join(', ')}.\n` +
            `Build every plugin first.`,
    );
    process.exit(1);
}

const checked = Object.keys(current);

if (update) {
    writeFileSync(baselinePath, JSON.stringify(current, null, 4) + '\n');
    console.log(`Wrote size baseline for ${checked.length} artifact(s):`);
    for (const name of checked) {
        console.log(`  ${name}: ${format(current[name])}`);
    }
    process.exit(0);
}

if (!existsSync(baselinePath)) {
    console.error(
        `No size-baseline.json found. Generate it with \`pnpm size:baseline\`.`,
    );
    process.exit(1);
}

const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
const failures = [];

for (const name of checked) {
    const base = baseline[name];
    const cur = current[name];
    if (!base) {
        failures.push(
            `${name}: no baseline entry (add one via \`pnpm size:baseline\`).`,
        );
        continue;
    }
    for (const metric of METRICS) {
        const budget = base[metric] + SLACK;
        const value = cur[metric];
        const status =
            value > budget ? 'FAIL' : value > base[metric] ? 'warn' : 'ok';
        const line =
            `  ${name} ${metric}: ${value} bytes ` +
            `(baseline ${base[metric]}, budget ${budget}) [${status}]`;
        if (status === 'FAIL') {
            failures.push(
                `${name} ${metric}: measured ${value} bytes, budget ${budget} bytes ` +
                    `(baseline ${base[metric]} + ${SLACK} slack) — over by ${value - budget}.`,
            );
        }
        console.log(line);
    }
}

printAttribution(current[ARTIFACTS[0]]);
if (process.argv.includes('--consumer')) await printConsumerSizes();

for (const name of unbuiltPlugins)
    console.log(`  ${name}: NOT CHECKED — not built.`);

if (failures.length > 0) {
    console.error(`\nArtifact grew beyond its budget:`);
    for (const f of failures) console.error(`  ${f}`);
    console.error(
        `\nShrink the artifact, or (if the growth is intended) re-record the ` +
            `budget with \`pnpm size:baseline\` in a reviewed commit.`,
    );
    process.exit(1);
}

console.log(`\nSize OK for ${checked.length} artifact(s).`);

// ---- The standing competitive budget -------------------------------------

const builtParts = COMPETITIVE_BUDGET.parts.filter((p) => existsSync(p));

if (builtParts.length < COMPETITIVE_BUDGET.parts.length) {
    const absent = COMPETITIVE_BUDGET.parts
        .filter((p) => !existsSync(p))
        .map((p) => relative(repoRoot, p));
    const message =
        `Competitive budget vs ${COMPETITIVE_BUDGET.competitor}: NOT CHECKED — ` +
        `not built: ${absent.join(', ')}.`;
    if (requirePair) {
        console.error(
            `\n${message}\nThis run demanded the pair (\`--require-pair\`); ` +
                `build every part first.`,
        );
        process.exit(1);
    }
    // A core-only build skips here; `build:all` passes `--require-pair`.
    console.log(`\n${message}`);
} else {
    const total = builtParts.reduce((sum, p) => sum + measure(p).gzip, 0);
    const parts = builtParts
        .map((p) => `${relative(repoRoot, p)} ${measure(p).gzip}`)
        .join(' + ');
    console.log(
        `\nCompetitive budget vs ${COMPETITIVE_BUDGET.competitor} (gzip): ` +
            `${total} of ${COMPETITIVE_BUDGET.gzip} ` +
            `(${COMPETITIVE_BUDGET.gzip - total} to spare)\n  ${parts}`,
    );
    if (total > COMPETITIVE_BUDGET.gzip) {
        console.error(
            `\nThe viewer a reader loads is now larger than ` +
                `${COMPETITIVE_BUDGET.competitor}: ${total} gzip against ` +
                `${COMPETITIVE_BUDGET.gzip}, over by ` +
                `${total - COMPETITIVE_BUDGET.gzip}.\n` +
                `Core may grow; the pair may not grow past this line. Shrink ` +
                `either part — this budget is not re-recorded to accommodate ` +
                `growth.`,
        );
        process.exit(1);
    }
}

function format({ raw, gzip, brotli }) {
    return `raw ${raw}  gzip ${gzip}  brotli ${brotli}`;
}

function printAttribution(artifact) {
    try {
        const { modules, stylesheet } = JSON.parse(
            readFileSync(attributionPath, 'utf8'),
        );
        const slices = {
            svelte: 0,
            components: 0,
            renderer: 0,
            utils: 0,
            state: 0,
            other: 0,
        };
        for (const { slice, min } of modules) slices[slice] += min;
        const jsMin = Object.values(slices).reduce((sum, min) => sum + min, 0);
        const jsGzip = artifact.gzip - stylesheet.gzip;
        const rows = [['Slice', 'Min bytes', 'JS share', 'Approx. gzip']];
        for (const [slice, min] of Object.entries(slices)) {
            const share = jsMin ? min / jsMin : 0;
            rows.push([
                slice,
                String(min),
                `${(share * 100).toFixed(1)}%`,
                String(Math.round(jsGzip * share)),
            ]);
        }
        rows.push([
            'stylesheet',
            String(stylesheet.raw),
            '—',
            String(stylesheet.gzip),
        ]);

        console.log('\nIIFE size attribution (bytes)');
        for (const [slice, min, share, gzip] of rows) {
            console.log(
                `  ${slice.padEnd(12)} ${min.padStart(9)} ${share.padStart(9)} ${gzip.padStart(13)}`,
            );
        }
        console.log('\n10 largest modules (min bytes)');
        modules.sort((a, b) => b.min - a.min);
        for (const { id, min } of modules.slice(0, 10)) {
            console.log(`  ${String(min).padStart(7)}  ${id}`);
        }
    } catch (error) {
        console.log(
            error.code === 'ENOENT'
                ? '\nIIFE size attribution report missing.'
                : `\nIIFE size attribution unavailable (${error.message}).`,
        );
    }
}

async function printConsumerSizes() {
    const name = 'core:svelte-consumer';
    try {
        const sizes = await svelteConsumerSizes(repoRoot);
        const [raw, gzip, brotli] = METRICS.map(
            (metric) => sizes[`${name}:${metric}`],
        );
        console.log(
            raw === undefined
                ? `\n${name}: NOT CHECKED — core library not built.`
                : `\n${name}: ${format({ raw, gzip, brotli })}`,
        );
    } catch (error) {
        console.log(`\n${name}: NOT CHECKED — ${error.message}`);
    }
}
