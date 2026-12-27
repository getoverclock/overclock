import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { type CDPSession, type Page } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from './browser';
import { resolvePagePath, selectLabPages } from './pages';
import { readFixtureIndex } from './paths';

/** Chrome's own counters read through DevTools `Performance.getMetrics`. Durations are turned into milliseconds. */
const CDP_METRICS = [
  'ScriptDuration',
  'RecalcStyleDuration',
  'RecalcStyleCount',
  'LayoutDuration',
  'LayoutCount',
  'TaskDuration',
] as const;
type CdpMetrics = Record<(typeof CDP_METRICS)[number], number>;

/** One page load. Fields that need the extension are null when it is off. */
export interface PerfRun {
  readonly startupMs: number | null;
  readonly features: Record<string, number>;
  readonly cls: number;
  readonly clsBeforePaint: number;
  readonly shiftSources: string[];
  /** Navigation start to the first paint with content; null when nothing was painted. */
  readonly fcpMs: number | null;
  readonly longTasks: number;
  readonly longTaskMs: number;
  readonly load: CdpMetrics;
  readonly guardMs: number | null;
  readonly guardWakes: number | null;
  readonly settingsReads: number | null;
  readonly idle: {
    readonly ms: number;
    readonly cdp: CdpMetrics;
    readonly longTasks: number;
    readonly guardWakes: number | null;
    readonly guardMs: number | null;
    readonly callbacks: number | null;
    readonly domWrites: number | null;
  } | null;
}

export interface PerfSummary {
  readonly path: string;
  readonly theme: string;
  readonly extension: boolean;
  readonly runs: number;
  readonly median: Record<string, number | null>;
  readonly features: Record<string, number>;
  readonly shiftSources: [string, number][];
  readonly all: PerfRun[];
}

// Runs in the page before its own scripts, so long tasks and shifts from the first byte are kept. A string, because
// tsx wraps named functions in a helper that does not exist in the page.
const RECORD_TIMELINE = `(() => {
  const store = { long: [], shifts: [] };
  window.ocLab = store;
  function describe(node) {
    const element = node instanceof Element ? node : node && node.parentElement;
    if (!element) return node ? node.nodeName : '?';
    const classes = [...element.classList].slice(0, 2).map((name) => '.' + name).join('');
    return element.tagName.toLowerCase() + (element.id ? '#' + element.id : '') + classes;
  }
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) store.long.push([entry.startTime, entry.duration]);
  }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.hadRecentInput) continue;
      store.shifts.push([entry.startTime, entry.value, entry.sources.map((source) => describe(source.node)).join(', ')]);
    }
  }).observe({ type: 'layout-shift', buffered: true });
})();`;

async function cdpMetrics(session: CDPSession): Promise<CdpMetrics> {
  const { metrics } = await session.send('Performance.getMetrics');
  const byName = new Map(metrics.map((metric) => [metric.name, metric.value]));
  return Object.fromEntries(
    CDP_METRICS.map((name) => {
      const value = byName.get(name) ?? 0;
      return [name, name.endsWith('Duration') ? Math.round(value * 10_000) / 10 : value];
    }),
  ) as CdpMetrics;
}

function metricsDelta(after: CdpMetrics, before: CdpMetrics): CdpMetrics {
  return Object.fromEntries(
    CDP_METRICS.map((name) => [name, Math.round((after[name] - before[name]) * 10) / 10]),
  ) as CdpMetrics;
}

function askProbe(page: Page, idleMs?: number): Promise<Record<string, unknown> | null> {
  return page.evaluate(
    (idle) =>
      new Promise<Record<string, unknown> | null>((done) => {
        const timer = setTimeout(
          () => {
            done(null);
          },
          (idle ?? 0) + 5000,
        );
        window.addEventListener(
          'message',
          (event: MessageEvent<{ type?: string; report?: Record<string, unknown> }>) => {
            if (event.data.type !== 'oc-dev-perf-ok' || !event.data.report) return;
            clearTimeout(timer);
            done(event.data.report);
          },
        );
        window.postMessage({ type: 'oc-dev-perf', idleMs: idle }, '*');
      }),
    idleMs,
  );
}

interface ProbeReport {
  scriptStart: number;
  features: { name: string; doneAt: number; totalMs: number }[];
  storageReads: { area: string; keys: string }[];
  contrastGuard?: { ms: number; wakes: number };
}

interface IdleReport {
  idle: { callbackCount: number; domWriteCount: number; contrastGuard?: { ms: number; wakes: number } };
}

/** Loads `path` once in a fresh browser and profile, then measures `idleMs` more of a page left alone. */
async function measureOnce(options: LaunchOptions, path: string, theme: string, idleMs: number): Promise<PerfRun> {
  const lab = await launchLab(options);
  try {
    let session: CDPSession | undefined;
    const load = await openLabPage(
      lab.context,
      path,
      theme,
      async (page) => {
        await page.addInitScript(RECORD_TIMELINE);
        session = await lab.context.newCDPSession(page);
        await session.send('Performance.enable');
      },
      { wait: 'quiet' },
    );
    if (!session) throw new Error('no DevTools session');
    const { page } = load;
    const atLoad = await cdpMetrics(session);
    const timeline = await page.evaluate(() => {
      const { long, shifts } = (
        window as unknown as { ocLab: { long: [number, number][]; shifts: [number, number, string][] } }
      ).ocLab;
      const paint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Infinity;
      return { long, shifts, paint, now: performance.now() };
    });
    const extension = (options.extension ?? true) && !options.pausedTheme;
    const probe = extension ? ((await askProbe(page)) as ProbeReport | null) : null;
    let idle: PerfRun['idle'] = null;
    if (idleMs > 0) {
      const idleProbe = extension ? ((await askProbe(page, idleMs)) as IdleReport | null) : null;
      if (!extension) await page.waitForTimeout(idleMs);
      const afterIdle = await cdpMetrics(session);
      const longAfter = await page.evaluate(
        (since) =>
          (window as unknown as { ocLab: { long: [number, number][] } }).ocLab.long.filter(([at]) => at > since).length,
        timeline.now,
      );
      idle = {
        ms: idleMs,
        cdp: metricsDelta(afterIdle, atLoad),
        longTasks: longAfter,
        guardWakes: idleProbe?.idle.contrastGuard?.wakes ?? null,
        guardMs: idleProbe?.idle.contrastGuard?.ms ?? null,
        callbacks: idleProbe?.idle.callbackCount ?? null,
        domWrites: idleProbe?.idle.domWriteCount ?? null,
      };
    }
    const doneAt = probe?.features.map((feature) => feature.doneAt) ?? [];
    return {
      startupMs: probe && doneAt.length ? Math.max(...doneAt) - probe.scriptStart : null,
      features: Object.fromEntries(probe?.features.map((feature) => [feature.name, feature.totalMs]) ?? []),
      cls: round(
        timeline.shifts.reduce((sum, [, value]) => sum + value, 0),
        4,
      ),
      clsBeforePaint: round(
        timeline.shifts.filter(([at]) => at < timeline.paint).reduce((sum, [, value]) => sum + value, 0),
        4,
      ),
      shiftSources: timeline.shifts
        .filter(([, value]) => value >= 0.001)
        .map(([, value, source]) => `${source} ${round(value, 3)}`),
      fcpMs: Number.isFinite(timeline.paint) ? timeline.paint : null,
      longTasks: timeline.long.length,
      longTaskMs: Math.round(timeline.long.reduce((sum, [, ms]) => sum + ms, 0)),
      load: atLoad,
      guardMs: probe?.contrastGuard?.ms ?? null,
      guardWakes: probe?.contrastGuard?.wakes ?? null,
      settingsReads: probe
        ? probe.storageReads.filter((read) => read.area === 'sync' && read.keys.includes('settings')).length
        : null,
      idle,
    };
  } finally {
    await lab.close();
  }
}

function round(value: number, digits: number): number {
  return Number(value.toFixed(digits));
}

function median(values: readonly (number | null | undefined)[]): number | null {
  const numbers = values.filter((value): value is number => typeof value === 'number').sort((a, b) => a - b);
  if (!numbers.length) return null;
  const middle = Math.floor(numbers.length / 2);
  const upper = numbers[middle] ?? 0;
  return numbers.length % 2 ? upper : round(((numbers[middle - 1] ?? upper) + upper) / 2, 4);
}

/** The flat numbers each summary keeps, by name. */
const FLAT: Record<string, (run: PerfRun) => number | null | undefined> = {
  startupMs: (run) => run.startupMs,
  cls: (run) => run.cls,
  clsBeforePaint: (run) => run.clsBeforePaint,
  fcpMs: (run) => run.fcpMs,
  longTasks: (run) => run.longTasks,
  longTaskMs: (run) => run.longTaskMs,
  scriptMs: (run) => run.load.ScriptDuration,
  recalcMs: (run) => run.load.RecalcStyleDuration,
  recalcCount: (run) => run.load.RecalcStyleCount,
  layoutMs: (run) => run.load.LayoutDuration,
  layoutCount: (run) => run.load.LayoutCount,
  taskMs: (run) => run.load.TaskDuration,
  guardMs: (run) => run.guardMs,
  guardWakes: (run) => run.guardWakes,
  settingsReads: (run) => run.settingsReads,
  idleScriptMs: (run) => run.idle?.cdp.ScriptDuration,
  idleRecalcMs: (run) => run.idle?.cdp.RecalcStyleDuration,
  idleTaskMs: (run) => run.idle?.cdp.TaskDuration,
  idleLongTasks: (run) => run.idle?.longTasks,
  idleGuardWakes: (run) => run.idle?.guardWakes,
  idleCallbacks: (run) => run.idle?.callbacks,
  idleDomWrites: (run) => run.idle?.domWrites,
};

export interface PerfOptions {
  readonly launch: LaunchOptions;
  readonly path: string;
  readonly theme: string;
  readonly runs: number;
  readonly idleMs: number;
}

/** Loads one page `runs` times, each in a fresh browser, and keeps the median of every number. */
export async function measurePage(options: PerfOptions): Promise<PerfSummary> {
  await ensureMirror();
  const all: PerfRun[] = [];
  for (let run = 0; run < options.runs; run++) {
    all.push(await measureOnce(options.launch, options.path, options.theme, options.idleMs));
  }
  return summarizeRuns(options, all);
}

function summarizeRuns(options: PerfOptions, all: PerfRun[]): PerfSummary {
  const featureNames = [...new Set(all.flatMap((run) => Object.keys(run.features)))];
  const sources = new Map<string, number>();
  for (const source of all.flatMap((run) => run.shiftSources.map((text) => text.replace(/ [\d.]+$/, '')))) {
    sources.set(source, (sources.get(source) ?? 0) + 1);
  }
  return {
    path: options.path,
    theme: options.launch.extension === false ? 'off' : options.theme,
    extension: options.launch.extension !== false,
    runs: options.runs,
    median: Object.fromEntries(Object.entries(FLAT).map(([name, pick]) => [name, median(all.map(pick))])),
    features: Object.fromEntries(featureNames.map((name) => [name, median(all.map((run) => run.features[name])) ?? 0])),
    shiftSources: [...sources].sort((a, b) => b[1] - a[1]).slice(0, 6),
    all,
  };
}

const TABLE_COLUMNS: [string, string][] = [
  ['startupMs', 'start'],
  ['cls', 'cls'],
  ['clsBeforePaint', 'cls<fcp'],
  ['longTaskMs', 'long ms'],
  ['scriptMs', 'script'],
  ['recalcMs', 'recalc'],
  ['recalcCount', 'recalc#'],
  ['layoutMs', 'layout'],
  ['layoutCount', 'layout#'],
  ['taskMs', 'task'],
  ['guardMs', 'guard'],
  ['settingsReads', 'set#'],
  ['idleGuardWakes', 'idle guard'],
  ['idleCallbacks', 'idle cb'],
  ['idleRecalcMs', 'idle recalc'],
  ['idleTaskMs', 'idle task'],
];

/** A fixed-width table of the medians, one row per summary. */
export function formatTable(rows: readonly { label: string; summary: PerfSummary }[]): string {
  const header = ['page', 'theme', ...TABLE_COLUMNS.map(([, title]) => title)];
  const body = rows.map(({ label, summary }) => [
    label,
    summary.theme,
    ...TABLE_COLUMNS.map(([name]) => {
      const value = summary.median[name];
      return value === null || value === undefined ? '-' : String(value);
    }),
  ]);
  const widths = header.map((title, column) =>
    Math.max(title.length, ...body.map((row) => (row[column] ?? '').length)),
  );
  return [header, ...body]
    .map((row) =>
      row
        .map((cell, column) => (column < 2 ? cell.padEnd(widths[column] ?? 0) : cell.padStart(widths[column] ?? 0)))
        .join('  '),
    )
    .join('\n');
}

/** The pages `perf-sweep` measures, by lab page id. */
export const SWEEP_PAGES = [
  'home',
  'problemset',
  'problem',
  'contest-standings',
  'blog-entry',
  'profile',
  'problemset-status',
  'submission',
] as const;
export const SWEEP_THEMES = ['classic', 'dark', 'tokyo-night'] as const;

interface Budget {
  readonly name: string;
  readonly pages?: readonly string[];
  readonly themes?: readonly string[];
  readonly metric: string;
  readonly max: number;
  /** The limit is `max` above the same page with the extension off. */
  readonly aboveOff?: boolean;
  /** Printed as a warning and does not fail the sweep. */
  readonly warnOnly?: boolean;
}

/**
 * Limits `perf-sweep` holds the extension to, on the medians of the lab's headless Chromium. Keep in step with the
 * Budgets section of docs/performance.md.
 */
export const BUDGETS: readonly Budget[] = [
  { name: 'layout shift', metric: 'cls', max: 0.2 },
  { name: 'problem page layout shift', pages: ['problem'], metric: 'cls', max: 0.05 },
  { name: 'filter bar page layout shift', pages: ['problemset', 'problemset-status'], metric: 'cls', max: 0.1 },
  { name: 'contrast guard work at load', metric: 'guardMs', max: 50 },
  { name: 'contrast guard idle wakes', metric: 'idleGuardWakes', max: 2 },
  { name: 'settings reads per page', metric: 'settingsReads', max: 1 },
  { name: 'style recalculation at load', metric: 'recalcMs', max: 40, aboveOff: true },
  { name: 'script time at load', metric: 'scriptMs', max: 115, aboveOff: true },
];

export interface SweepRow {
  label: string;
  summary: PerfSummary;
}

/** Digits after the decimal point, as the number is written. */
function decimalsOf(value: number): number {
  return String(value).split('.')[1]?.length ?? 0;
}

/**
 * Lists every budget a sweep breaks. Values are compared with the limit at full precision; the message prints the
 * limit with as many decimals as the budget and the baseline are written with.
 */
export function checkBudgets(rows: readonly SweepRow[]): { broken: string[]; warnings: string[] } {
  const broken: string[] = [];
  const warnings: string[] = [];
  for (const { label, summary } of rows) {
    if (!summary.extension) continue;
    const off = rows.find((row) => row.label === label && !row.summary.extension)?.summary;
    for (const budget of BUDGETS) {
      if (budget.pages && !budget.pages.includes(label)) continue;
      if (budget.themes && !budget.themes.includes(summary.theme)) continue;
      const base = budget.aboveOff ? off?.median[budget.metric] : 0;
      if (typeof base !== 'number') continue;
      const limit = base + budget.max;
      const value = summary.median[budget.metric];
      if (typeof value === 'number' && value > limit) {
        const shown = limit.toFixed(Math.max(decimalsOf(base), decimalsOf(budget.max)));
        (budget.warnOnly ? warnings : broken).push(
          `${label}/${summary.theme}: ${budget.name} ${budget.metric}=${value} > ${shown}`,
        );
      }
    }
  }
  return { broken, warnings };
}

export interface SweepOptions {
  readonly launch: LaunchOptions;
  readonly out: string;
  readonly runs: number;
  readonly idleMs: number;
  readonly concurrency: number;
  readonly pages?: readonly string[];
  readonly themes: readonly string[];
}

/**
 * Measures the sweep pages in each theme and once with the extension off, writes `perf.json` and `perf.txt` to
 * `out`, and lists every broken budget.
 */
export async function perfSweep(options: SweepOptions): Promise<Record<string, unknown>> {
  const vars = readFixtureIndex().vars;
  const ids = options.pages ?? SWEEP_PAGES;
  const pagesLeft = selectLabPages(ids);
  const started = Date.now();
  await ensureMirror();
  const rows: SweepRow[] = [];
  // A discarded first load and a rotated variant order per run: a cold first variant measured up to 12 ms more.
  const worker = async (): Promise<void> => {
    for (let page = pagesLeft.shift(); page; page = pagesLeft.shift()) {
      const variants = [...options.themes, 'off'].map((theme) => {
        const off = theme === 'off';
        const pageOptions: PerfOptions = {
          launch: { ...options.launch, extension: !off },
          path: resolvePagePath(page, vars),
          theme: off ? 'classic' : theme,
          runs: options.runs,
          idleMs: options.idleMs,
        };
        return { pageOptions, all: [] as PerfRun[] };
      });
      for (let run = -1; run < options.runs; run++) {
        const order =
          run < 0
            ? variants.slice(0, 1)
            : [...variants.slice(run % variants.length), ...variants.slice(0, run % variants.length)];
        for (const variant of order) {
          const { launch, path, theme, idleMs } = variant.pageOptions;
          const measured = await measureOnce(launch, path, theme, idleMs);
          if (run >= 0) variant.all.push(measured);
        }
      }
      for (const variant of variants)
        rows.push({ label: page.id, summary: summarizeRuns(variant.pageOptions, variant.all) });
      process.stderr.write(`${page.id} done\n`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.concurrency) }, worker));
  const themeOrder = [...options.themes, 'off'];
  rows.sort(
    (a, b) =>
      ids.indexOf(a.label) - ids.indexOf(b.label) ||
      themeOrder.indexOf(a.summary.theme) - themeOrder.indexOf(b.summary.theme),
  );
  const { broken, warnings } = checkBudgets(rows);
  mkdirSync(options.out, { recursive: true });
  writeFileSync(
    join(options.out, 'perf.json'),
    JSON.stringify({ runs: options.runs, idleMs: options.idleMs, budgets: BUDGETS, broken, warnings, rows }, null, 2),
  );
  const table = formatTable(rows);
  writeFileSync(
    join(options.out, 'perf.txt'),
    `${table}\n\nbroken budgets:\n${broken.join('\n') || 'none'}\n\nwarnings:\n${warnings.join('\n') || 'none'}\n`,
  );
  process.stderr.write(`${table}\n`);
  return {
    ok: broken.length === 0,
    out: options.out,
    rows: rows.length,
    broken,
    warnings,
    seconds: (Date.now() - started) / 1000,
  };
}
