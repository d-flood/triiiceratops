// Summarizes V8 .cpuprofile files into self-time by function and by category.

import { basename } from 'node:path';

/** Self time per node id, in ms. */
function selfTimes(profile) {
    const self = new Map();
    const { samples = [], timeDeltas = [] } = profile;
    for (let i = 0; i < samples.length; i++) {
        const dt = (timeDeltas[i + 1] ?? 0) / 1000;
        self.set(samples[i], (self.get(samples[i]) ?? 0) + dt);
    }
    return self;
}

function category({ functionName, url }) {
    if (functionName === '(idle)') return 'idle';
    if (functionName === '(garbage collector)') return 'gc';
    if (functionName === '(program)') return 'program (native/browser)';
    if (url.endsWith('/element.js')) return 'viewer bundle';
    if (url.endsWith('/bench-page.js')) return 'bench harness';
    if (url === '') return 'native calls (DOM, builtins)';
    return basename(url);
}

/** Aggregates profiles (one target, one scenario) into averaged per-run tables. */
export function summarize(profiles, top = 20) {
    const fns = new Map();
    const cats = new Map();
    for (const profile of profiles) {
        const self = selfTimes(profile);
        for (const node of profile.nodes) {
            const ms = self.get(node.id);
            if (!ms) continue;
            const f = node.callFrame;
            const key = `${f.functionName || '(anonymous)'} ${f.url ? `${basename(f.url)}:${f.lineNumber + 1}:${f.columnNumber + 1}` : ''}`;
            fns.set(key, (fns.get(key) ?? 0) + ms);
            const c = category(f);
            cats.set(c, (cats.get(c) ?? 0) + ms);
        }
    }
    const n = profiles.length || 1;
    const rows = (m) =>
        [...m].map(([k, v]) => [k, v / n]).sort((a, b) => b[1] - a[1]);
    const busy = rows(cats)
        .filter(([k]) => k !== 'idle')
        .reduce((s, [, v]) => s + v, 0);
    return {
        busyMs: busy,
        categories: rows(cats),
        functions: rows(fns).slice(0, top),
    };
}

export function formatSummary(title, summary) {
    const lines = [
        `### ${title} — ${summary.busyMs.toFixed(1)} ms busy (non-idle) per run`,
        '',
        '| category | ms/run |',
        '| --- | ---: |',
        ...summary.categories.map(([k, v]) => `| ${k} | ${v.toFixed(1)} |`),
        '',
        '| self time | ms/run |',
        '| --- | ---: |',
        ...summary.functions.map(
            ([k, v]) => `| \`${k.replace(/\|/g, '\\|')}\` | ${v.toFixed(2)} |`,
        ),
        '',
    ];
    return lines.join('\n');
}
