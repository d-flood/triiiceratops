// Statistics and markdown reporting for bench results.

export function median(xs) {
    if (!xs.length) return NaN;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function quantile(sorted, p) {
    const i = (sorted.length - 1) * p;
    const lo = Math.floor(i);
    return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo);
}

function iqr(xs) {
    const s = [...xs].sort((a, b) => a - b);
    return quantile(s, 0.75) - quantile(s, 0.25);
}

/** Deterministic PRNG so repeated reports of one result file agree. */
function mulberry32(seed) {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Bootstrap 95% CI of median(head)/median(base) − 1. */
export function relativeDelta(base, head, resamples = 4000) {
    const rand = mulberry32(0x5eed);
    const pick = (xs) => {
        const out = new Array(xs.length);
        for (let i = 0; i < xs.length; i++)
            out[i] = xs[Math.floor(rand() * xs.length)];
        return median(out);
    };
    const mb = median(base);
    const mh = median(head);
    const deltas = [];
    for (let i = 0; i < resamples; i++) {
        const b = pick(base);
        if (b !== 0) deltas.push(pick(head) / b - 1);
    }
    deltas.sort((a, b) => a - b);
    return {
        delta: mb === 0 ? NaN : mh / mb - 1,
        lo: deltas.length ? quantile(deltas, 0.025) : NaN,
        hi: deltas.length ? quantile(deltas, 0.975) : NaN,
    };
}

/** Metrics shown per scenario after the scenario's own: CDP main-thread deltas and post-GC heap. */
const CDP_SHOWN = [
    'taskMs',
    'scriptMs',
    'styleMs',
    'layoutMs',
    'heapMB',
    'nodes',
];

const fmt = (v) =>
    !Number.isFinite(v)
        ? '—'
        : Math.abs(v) >= 100
          ? v.toFixed(0)
          : Math.abs(v) >= 10
            ? v.toFixed(1)
            : v.toFixed(2);
const pct = (v) =>
    Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%` : '—';

const verdictOf = (lo, hi) =>
    hi < 0 ? '✅' : lo > 0 ? '❌' : Number.isFinite(lo) ? '≈' : '';

function metricKeys(scenario, samples) {
    const own = Object.keys(samples[0] ?? {}).filter(
        (k) => !CDP_SHOWN.includes(k) && !k.startsWith('cdp.'),
    );
    const primary = scenario.primary;
    return [
        primary,
        ...own.filter((k) => k !== primary),
        ...CDP_SHOWN.filter((k) => k in (samples[0] ?? {})),
    ];
}

/** `results[scenario][target] = samples[]`. Two targets → comparison; otherwise per-target medians. */
export function formatReport({ targets, scenarios, results, meta }) {
    const names = targets.map((t) => t.name);
    const compare = names.length === 2;
    const lines = [
        '# Viewer benchmark',
        '',
        `runs ${meta.runs} (+${meta.warmups} warmup) · CPU ×${meta.cpu} · ${meta.capturedAt}`,
        '',
        ...targets.map((t) => `- **${t.name}**: ${t.label}`),
        '',
    ];
    if (compare) {
        lines.push(
            `Δ = median(${names[1]}) / median(${names[0]}) − 1, 95% bootstrap CI. ✅ lower, ❌ higher, ≈ CI spans 0. ★ primary metric.`,
            '',
            `| scenario | ★ metric | ${names[0]} | ${names[1]} | Δ | 95% CI | |`,
            '| --- | --- | ---: | ---: | ---: | :---: | :-: |',
        );
        for (const scenario of scenarios) {
            const [a, b] = names.map((n) =>
                (results[scenario.name]?.[n] ?? [])
                    .map((s) => s[scenario.primary])
                    .filter(Number.isFinite),
            );
            if (!a.length || !b.length) continue;
            const { delta, lo, hi } = relativeDelta(a, b);
            lines.push(
                `| ${scenario.name} | ${scenario.primary} | ${fmt(median(a))} | ${fmt(median(b))} | ${pct(delta)} | ${pct(lo)} … ${pct(hi)} | ${verdictOf(lo, hi)} |`,
            );
        }
        lines.push('');
    }
    for (const scenario of scenarios) {
        const byTarget = results[scenario.name];
        if (!byTarget) continue;
        const first = byTarget[names[0]] ?? [];
        lines.push(`## ${scenario.name}`, '', `_${scenario.description}_`, '');
        if (compare) {
            lines.push(
                `| metric | ${names[0]} | ${names[1]} | Δ | 95% CI | |`,
                '| --- | ---: | ---: | ---: | :---: | :-: |',
            );
        } else {
            lines.push(
                `| metric | ${names.map((n) => `${n} median (IQR)`).join(' | ')} |`,
                `| --- | ${names.map(() => '---:').join(' | ')} |`,
            );
        }
        for (const key of metricKeys(scenario, first)) {
            const series = names.map((n) =>
                (byTarget[n] ?? []).map((s) => s[key]).filter(Number.isFinite),
            );
            if (!series.every((s) => s.length)) continue;
            if (
                key.endsWith('Ms') &&
                series.every((s) => Math.abs(median(s)) < 0.5)
            )
                continue;
            const label = key === scenario.primary ? `★ ${key}` : key;
            if (!compare) {
                lines.push(
                    `| ${label} | ${series.map((s) => `${fmt(median(s))} (${fmt(iqr(s))})`).join(' | ')} |`,
                );
                continue;
            }
            const [a, b] = series;
            const { delta, lo, hi } = relativeDelta(a, b);
            lines.push(
                `| ${label} | ${fmt(median(a))} | ${fmt(median(b))} | ${pct(delta)} | ${pct(lo)} … ${pct(hi)} | ${verdictOf(lo, hi)} |`,
            );
        }
        lines.push('');
    }
    return lines.join('\n');
}
