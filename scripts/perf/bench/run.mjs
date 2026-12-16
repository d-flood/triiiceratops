// Viewer benchmark runner: interleaves targets per sample so drift hits both equally.
//
//   node scripts/perf/bench/run.mjs                       # core scenarios, working tree only
//   node scripts/perf/bench/run.mjs --base main           # main vs working tree
//   node scripts/perf/bench/run.mjs --base main --all     # plus renderer sweeps
//   node scripts/perf/bench/run.mjs --base ../a --head ../b --scenarios navigate,panel_open
//   node scripts/perf/bench/run.mjs --base main --profile --unminified --runs 3
//
// A directory target uses its existing perf element build (--build rebuilds it); a git ref is
// built once in a temporary worktree and cached by SHA under perf-results/.bench-cache.

import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
    REPO_ROOT,
    addWorktree,
    heading,
    log,
    parseArgs,
    removeWorktree,
    resolveSha,
    run,
    step,
    warn,
} from '../lib.mjs';
import { launchBrowser, perfElementPath, startTarget } from './harness.mjs';
import { formatSummary, summarize } from './profile.mjs';
import { formatReport, median } from './report.mjs';
import { SCENARIOS } from './scenarios.mjs';

const VIEWPORT = { width: 1280, height: 800 };
const UNMINIFIED_DIR = '.svelte-kit/perf-dist-unminified';
const CACHE_DIR = join(REPO_ROOT, 'perf-results', '.bench-cache');

const args = parseArgs(process.argv.slice(2));

if (args.list) {
    for (const s of SCENARIOS)
        log(`${s.name.padEnd(18)} ${s.group.padEnd(9)} ${s.description}`);
    process.exit(0);
}

const opts = {
    runs: Number(args.runs ?? 6),
    warmups: Number(args.warmups ?? 1),
    cpu: Number(args.cpu ?? 1),
    profile: Boolean(args.profile),
    unminified: Boolean(args.unminified),
    build: Boolean(args.build),
    outDir: resolve(
        String(
            args['out-dir'] ??
                join(
                    REPO_ROOT,
                    'perf-results',
                    `bench-${new Date().toISOString().replace(/[:.]/g, '-')}`,
                ),
        ),
    ),
};

const wanted = args.scenarios ? String(args.scenarios).split(',') : null;
const scenarios = wanted
    ? wanted.map((n) => {
          const s = SCENARIOS.find((x) => x.name === n);
          if (!s) throw new Error(`unknown scenario ${n} (see --list)`);
          return s;
      })
    : SCENARIOS.filter((s) => args.all || s.group === 'core');

async function pnpm(root, ...argv) {
    await run('pnpm', argv, { cwd: root, timeout: 900_000 });
}

async function buildElement(root) {
    step(`build perf element ${root}`);
    for (const script of ['gen:icons', 'gen:state', 'build:perf-element'])
        await pnpm(root, '--filter', 'triiiceratops', 'run', script);
}

/** Readable function names for CPU profiles; the element config runs terser as a plugin, so `--minify false` alone is not enough. */
async function buildUnminified(root) {
    step(`unminified perf element ${root}`);
    const core = join(root, 'packages/core');
    const config = join(core, '.svelte-kit/bench-unminified.config.mjs');
    mkdirSync(dirname(config), { recursive: true });
    writeFileSync(
        config,
        `import base from '../vite.config.perf-element.ts';
export default {
    ...base,
    plugins: base.plugins.flat(Infinity).filter((p) => !p?.name?.includes('terser')),
    build: { ...base.build, minify: false, outDir: '${UNMINIFIED_DIR}' },
};
`,
    );
    await pnpm(
        root,
        '--filter',
        'triiiceratops',
        'exec',
        'vite',
        'build',
        '--config',
        config,
        '--logLevel',
        'error',
    );
    return join(core, UNMINIFIED_DIR, 'triiiceratops-perf-element.iife.js');
}

async function describe(root) {
    try {
        const sha = (
            await run('git', ['rev-parse', '--short', 'HEAD'], { cwd: root })
        ).trim();
        const dirty = (
            await run('git', ['status', '--porcelain'], { cwd: root })
        ).trim();
        return `${root} @ ${sha}${dirty ? ' (dirty)' : ''}`;
    } catch {
        return root;
    }
}

const elementFor = (root) =>
    opts.unminified ? buildUnminified(root) : perfElementPath(root);

async function resolveTarget(name, spec) {
    if (existsSync(spec) && statSync(spec).isDirectory()) {
        const root = resolve(spec);
        if (opts.build) await buildElement(root);
        return {
            name,
            label: await describe(root),
            element: await elementFor(root),
        };
    }
    const sha = await resolveSha(spec);
    const label = `${spec} @ ${sha.slice(0, 10)}`;
    const cached = join(
        CACHE_DIR,
        `${sha}${opts.unminified ? '.unminified' : ''}.js`,
    );
    if (!existsSync(cached)) {
        const root = mkdtempSync(join(tmpdir(), `tri-bench-${name}-`));
        step(`worktree ${label} → ${root}`);
        await addWorktree(root, sha);
        try {
            await pnpm(
                root,
                'install',
                '--frozen-lockfile',
                '--prefer-offline',
            );
            await buildElement(root);
            mkdirSync(CACHE_DIR, { recursive: true });
            cpSync(await elementFor(root), cached);
        } finally {
            await removeWorktree(root);
        }
    }
    return { name, label, element: cached };
}

async function cdpMetrics(cdp) {
    const { metrics } = await cdp.send('Performance.getMetrics');
    return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

async function sample(browser, target, scenario) {
    const context = await browser.newContext({ viewport: VIEWPORT });
    try {
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Performance.enable');
        if (opts.cpu > 1)
            await cdp.send('Emulation.setCPUThrottlingRate', {
                rate: opts.cpu,
            });
        await page.goto(`${target.baseURL}${scenario.page ?? '/'}`, {
            waitUntil: 'load',
        });
        await scenario.setup?.(page);
        const before = await cdpMetrics(cdp);
        if (opts.profile) {
            await cdp.send('Profiler.enable');
            await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
            await cdp.send('Profiler.start');
        }
        const own = await scenario.run(page, { cdp, baseURL: target.baseURL });
        const profile = opts.profile
            ? (await cdp.send('Profiler.stop')).profile
            : null;
        const after = await cdpMetrics(cdp);
        const ms = (k) => (after[k] - before[k]) * 1000;
        const out = {
            ...own,
            taskMs: ms('TaskDuration'),
            scriptMs: ms('ScriptDuration'),
            styleMs: ms('RecalcStyleDuration'),
            layoutMs: ms('LayoutDuration'),
        };
        if (scenario.gc) {
            await cdp.send('HeapProfiler.collectGarbage');
            const m = await cdpMetrics(cdp);
            out.heapMB = m.JSHeapUsedSize / 1048576;
            out.nodes = m.Nodes;
        }
        return { out, profile };
    } finally {
        await context.close();
    }
}

async function sampleWithRetry(browser, target, scenario, tries = 3) {
    for (let t = 1; ; t++) {
        try {
            return await sample(browser, target, scenario);
        } catch (err) {
            if (t >= tries) throw err;
            warn(
                `${scenario.name}/${target.name}: ${err.message.split('\n')[0]} — retrying`,
            );
        }
    }
}

const specs = [
    ...(args.base ? [['base', String(args.base)]] : []),
    ['head', String(args.head ?? REPO_ROOT)],
];

heading('Preparing targets');
const servers = [];
let browser;
try {
    for (const [name, spec] of specs) {
        const t = await resolveTarget(name, spec);
        servers.push({ ...t, ...(await startTarget(t)) });
        log(`  ${t.name}: ${t.label}`);
    }
    browser = await launchBrowser();
    mkdirSync(opts.outDir, { recursive: true });

    const results = {};
    const profiles = {};
    for (const scenario of scenarios) {
        heading(`${scenario.name} — ${scenario.description}`);
        results[scenario.name] = Object.fromEntries(
            servers.map((t) => [t.name, []]),
        );
        profiles[scenario.name] = Object.fromEntries(
            servers.map((t) => [t.name, []]),
        );
        for (let i = 0; i < opts.warmups + opts.runs; i++) {
            const order = i % 2 ? [...servers].reverse() : servers;
            for (const target of order) {
                const { out, profile } = await sampleWithRetry(
                    browser,
                    target,
                    scenario,
                );
                if (i < opts.warmups) continue;
                results[scenario.name][target.name].push(out);
                if (profile) {
                    profiles[scenario.name][target.name].push(profile);
                    writeFileSync(
                        join(
                            opts.outDir,
                            `${scenario.name}.${target.name}.${i - opts.warmups}.cpuprofile`,
                        ),
                        JSON.stringify(profile),
                    );
                }
            }
        }
        log(
            `  ${scenario.primary}: ` +
                servers
                    .map((t) => {
                        const xs = results[scenario.name][t.name].map(
                            (s) => s[scenario.primary],
                        );
                        return `${t.name} ${median(xs).toFixed(2)}`;
                    })
                    .join(' · '),
        );
    }

    const meta = { ...opts, capturedAt: new Date().toISOString() };
    const targets = servers.map(({ name, label }) => ({ name, label }));
    writeFileSync(
        join(opts.outDir, 'results.json'),
        JSON.stringify({ meta, targets, results }, null, 2),
    );
    const report = formatReport({ targets, scenarios, results, meta });
    writeFileSync(join(opts.outDir, 'report.md'), report);
    log(`\n${report}`);

    if (opts.profile) {
        const md = ['# CPU profile summary', ''];
        for (const scenario of scenarios) {
            md.push(`## ${scenario.name}`, '');
            for (const t of servers) {
                md.push(
                    formatSummary(
                        t.name,
                        summarize(profiles[scenario.name][t.name]),
                    ),
                );
            }
        }
        writeFileSync(join(opts.outDir, 'profile.md'), md.join('\n'));
    }
    log(`\nwrote ${opts.outDir}`);
} finally {
    await browser?.close();
    for (const s of servers) await s.close();
}
