import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { type CDPSession } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from './browser';
import { REPO_DIR } from './paths';

/** Chrome's per-selector counters, from the `SelectorStats` trace events of `disabled-by-default-blink.debug`. */
interface SelectorTiming {
  readonly selector: string;
  readonly style_sheet_id: string;
  readonly 'elapsed (us)': number;
  readonly match_attempts: number;
  readonly match_count: number;
  readonly fast_reject_count: number;
}

interface TraceEvent {
  readonly name: string;
  readonly cat: string;
  readonly ph: string;
  readonly ts: number;
  readonly dur?: number;
  readonly tid: number;
  readonly args?: {
    readonly selector_stats?: { readonly selector_timings: readonly SelectorTiming[] };
    readonly elementCount?: number;
    readonly data?: Record<string, unknown>;
  };
}

/** One selector summed over a page load. */
export interface SelectorRow {
  readonly selector: string;
  readonly source: string;
  readonly elapsedMs: number;
  readonly attempts: number;
  readonly matches: number;
  readonly fastRejects: number;
}

const STATS_CATEGORIES = ['disabled-by-default-blink.debug', 'devtools.timeline'];
const INVALIDATION_CATEGORIES = ['devtools.timeline', 'disabled-by-default-devtools.timeline.invalidationTracking'];

/** Loads `path` in a fresh browser with a trace running from before navigation until the page is quiet. */
async function traceLoad(
  launch: LaunchOptions,
  path: string,
  theme: string,
  categories: readonly string[],
): Promise<{ events: TraceEvent[]; elements: number }> {
  const lab = await launchLab(launch);
  try {
    const events: TraceEvent[] = [];
    let session: CDPSession | undefined;
    let finish: () => void = () => undefined;
    const finished = new Promise<void>((done) => {
      finish = done;
    });
    const load = await openLabPage(
      lab.context,
      path,
      theme,
      async (page) => {
        session = await lab.context.newCDPSession(page);
        session.on('Tracing.dataCollected', (chunk) => {
          events.push(...(chunk.value as unknown as TraceEvent[]));
        });
        session.on('Tracing.tracingComplete', () => {
          finish();
        });
        await session.send('Tracing.start', {
          transferMode: 'ReportEvents',
          traceConfig: { includedCategories: [...categories] },
        });
      },
      { wait: 'quiet' },
    );
    if (!session) throw new Error('no DevTools session');
    const elements = await load.page.evaluate(() => document.querySelectorAll('*').length);
    await session.send('Tracing.end');
    await finished;
    return { events, elements };
  } finally {
    await lab.close();
  }
}

/** Collapses the spelling differences between a source selector and Chrome's serialization of it. */
export function normalizeSelector(selector: string): string {
  return selector
    .replace(/["']/g, '')
    .replace(/::?(before|after|first-line|first-letter)\b/g, '::$1')
    .replace(/\s*([>+~,()[\]=])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Splits a selector list at its top-level commas. */
function splitSelectorList(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < list.length; index++) {
    const char = list[index];
    if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (char === ',' && depth === 0) {
      parts.push(list.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(list.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(full);
    return entry.name.endsWith('.css') ? [full] : [];
  });
}

/** Maps every complex selector in `src/**\/*.css` to `file:line` of its rule. Nested at-rules are walked through. */
export function indexSourceSelectors(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of cssFiles(join(REPO_DIR, 'src'))) {
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
    const name = relative(REPO_DIR, file);
    let preludeStart = 0;
    for (let index = 0; index < text.length; index++) {
      const char = text[index];
      if (char === ';' || char === '}') preludeStart = index + 1;
      if (char !== '{') continue;
      const raw = text.slice(preludeStart, index);
      const prelude = raw.trim();
      preludeStart = index + 1;
      if (!prelude || prelude.startsWith('@') || /^(from|to|[\d.]+%)/.test(prelude)) continue;
      const offset = raw.length - raw.trimStart().length;
      const line = text.slice(0, index - raw.length + offset).split('\n').length;
      for (const selector of splitSelectorList(prelude)) {
        const key = normalizeSelector(selector);
        if (!found.has(key)) found.set(key, `${name}:${line}`);
      }
    }
  }
  return found;
}

/** Why each style recalculation ran: inside a script (forced by a read of style or layout) or in a rendering frame. */
function recalcCauses(events: readonly TraceEvent[]): {
  count: number;
  ms: number;
  elements: number;
  byCause: Record<string, { count: number; ms: number; elements: number }>;
  /** Recalculations Overclock's scripts forced, by the function the browser called: `name url:line:column`. */
  forcedByOverclock: Record<string, { count: number; ms: number; elements: number }>;
} {
  const recalcs = events.filter((event) => event.name === 'UpdateLayoutTree' && event.ph === 'X');
  const scripts = events.filter(
    (event) =>
      event.ph === 'X' &&
      ['FunctionCall', 'EvaluateScript', 'TimerFire', 'FireAnimationFrame', 'ParseHTML'].includes(event.name),
  );
  const byCause: Record<string, { count: number; ms: number; elements: number }> = {};
  const forcedByOverclock: Record<string, { count: number; ms: number; elements: number }> = {};
  let ms = 0;
  let elements = 0;
  for (const recalc of recalcs) {
    const parents = scripts.filter(
      (parent) =>
        parent.tid === recalc.tid &&
        parent.ts <= recalc.ts &&
        parent.ts + (parent.dur ?? 0) >= recalc.ts + (recalc.dur ?? 0),
    );
    const inner = parents.sort((a, b) => b.ts - a.ts)[0];
    let cause = 'rendering frame';
    if (inner?.name === 'ParseHTML') cause = 'HTML parser';
    else if (inner) {
      const url: unknown = inner.args?.data?.url;
      const where =
        typeof url !== 'string' || !url ? 'unknown' : url.includes('chrome-extension://') ? 'overclock' : 'page';
      cause = `forced in script (${where})`;
    }
    const recalcMs = (recalc.dur ?? 0) / 1000;
    const buckets = [(byCause[cause] ??= { count: 0, ms: 0, elements: 0 })];
    if (cause === 'forced in script (overclock)') {
      const data = (inner?.args?.data ?? {}) as {
        functionName?: string;
        url?: string;
        lineNumber?: number;
        columnNumber?: number;
      };
      const file = (data.url ?? '').replace(/^.*\//, '');
      const fn = `${data.functionName ?? '(anonymous)'} ${file}:${data.lineNumber ?? ''}:${data.columnNumber ?? ''}`;
      buckets.push((forcedByOverclock[fn] ??= { count: 0, ms: 0, elements: 0 }));
    }
    for (const bucket of buckets) {
      bucket.count++;
      bucket.ms = Math.round((bucket.ms + recalcMs) * 10) / 10;
      bucket.elements += recalc.args?.elementCount ?? 0;
    }
    ms += recalcMs;
    elements += recalc.args?.elementCount ?? 0;
  }
  return { count: recalcs.length, ms: Math.round(ms * 10) / 10, elements, byCause, forcedByOverclock };
}

/** The style invalidations behind the recalculations: Chrome's reasons, and which change scheduled them on what node. */
function invalidations(events: readonly TraceEvent[]): {
  reasons: [string, number][];
  scheduled: [string, number][];
} {
  const count = (keys: string[]): [string, number][] => {
    const totals = new Map<string, number>();
    for (const key of keys) totals.set(key, (totals.get(key) ?? 0) + 1);
    return [...totals].sort((a, b) => b[1] - a[1]).slice(0, 15);
  };
  const data = (name: string): Record<string, unknown>[] =>
    events.filter((event) => event.name === name).map((event) => event.args?.data ?? {});
  return {
    reasons: count(data('StyleRecalcInvalidationTracking').map((entry) => String(entry.reason))),
    scheduled: count(
      data('ScheduleStyleInvalidationTracking').map((entry) => {
        const change = ['changedPseudo', 'changedClass', 'changedAttribute', 'changedId']
          .filter((key) => entry[key] !== undefined)
          .map((key) => `${key.slice(7).toLowerCase()} ${String(entry[key])}`)
          .join(' ');
        return `${change || '?'} on ${String(entry.nodeName).slice(0, 60)}`;
      }),
    ),
  };
}

export interface SelectorReport {
  readonly path: string;
  readonly theme: string;
  readonly elements: number;
  readonly selectorMs: number;
  readonly overclockSelectorMs: number;
  readonly recalc: ReturnType<typeof recalcCauses>;
  readonly invalidations: ReturnType<typeof invalidations>;
  readonly byFile: { file: string; ms: number; selectors: number }[];
  readonly top: SelectorRow[];
}

/**
 * Loads a page twice: once with Chrome's selector statistics on, summed per selector and mapped to its source file,
 * and once with invalidation tracking on, for the count and causes of style recalculations. Both traces slow style
 * work down, so their times rank selectors; the untraced time comes from `lab perf`.
 */
export async function measureSelectors(options: {
  launch: LaunchOptions;
  path: string;
  theme: string;
  top: number;
}): Promise<SelectorReport> {
  await ensureMirror();
  const stats = await traceLoad(options.launch, options.path, options.theme, STATS_CATEGORIES);
  const tracked = await traceLoad(options.launch, options.path, options.theme, INVALIDATION_CATEGORIES);
  const totals = new Map<string, { sheet: string; us: number; attempts: number; matches: number; rejects: number }>();
  for (const event of stats.events) {
    for (const timing of event.args?.selector_stats?.selector_timings ?? []) {
      const row = totals.get(timing.selector) ?? {
        sheet: timing.style_sheet_id,
        us: 0,
        attempts: 0,
        matches: 0,
        rejects: 0,
      };
      row.us += timing['elapsed (us)'];
      row.attempts += timing.match_attempts;
      row.matches += timing.match_count;
      row.rejects += timing.fast_reject_count;
      totals.set(timing.selector, row);
    }
  }
  const index = indexSourceSelectors();
  const sheetHits = new Map<string, number>();
  for (const [selector, row] of totals) {
    if (index.has(normalizeSelector(selector))) sheetHits.set(row.sheet, (sheetHits.get(row.sheet) ?? 0) + 1);
  }
  const overclockSheet = [...sheetHits].sort((a, b) => b[1] - a[1])[0]?.[0];
  const rows: SelectorRow[] = [...totals].map(([selector, row]) => {
    const line = index.get(normalizeSelector(selector));
    const source = line ?? (row.sheet === overclockSheet ? 'overclock (unmapped)' : 'page');
    return {
      selector,
      source,
      elapsedMs: row.us / 1000,
      attempts: row.attempts,
      matches: row.matches,
      fastRejects: row.rejects,
    };
  });
  rows.sort((a, b) => b.elapsedMs - a.elapsedMs);
  const files = new Map<string, { ms: number; selectors: number }>();
  for (const row of rows) {
    const file = row.source.replace(/:\d+$/, '');
    const entry = files.get(file) ?? { ms: 0, selectors: 0 };
    entry.ms += row.elapsedMs;
    entry.selectors++;
    files.set(file, entry);
  }
  const sum = (list: readonly SelectorRow[]): number =>
    Math.round(list.reduce((total, row) => total + row.elapsedMs, 0) * 10) / 10;
  return {
    path: options.path,
    theme: options.theme,
    elements: stats.elements,
    selectorMs: sum(rows),
    overclockSelectorMs: sum(rows.filter((row) => row.source !== 'page')),
    recalc: recalcCauses(tracked.events),
    invalidations: invalidations(tracked.events),
    byFile: [...files]
      .map(([file, entry]) => ({ file, ms: Math.round(entry.ms * 10) / 10, selectors: entry.selectors }))
      .sort((a, b) => b.ms - a.ms),
    top: rows.slice(0, options.top).map((row) => ({ ...row, elapsedMs: Math.round(row.elapsedMs * 100) / 100 })),
  };
}

/** A readable form of one report. */
export function formatSelectorReport(report: SelectorReport): string {
  const lines = [
    `${report.path} in ${report.theme}: ${report.elements} elements`,
    `selector matching ${report.selectorMs} ms in the stats trace, ${report.overclockSelectorMs} ms of it in Overclock's sheet`,
    `style recalculations ${report.recalc.count} (${report.recalc.ms} ms, ${report.recalc.elements} element styles) in the invalidation trace:`,
    ...Object.entries(report.recalc.byCause).map(
      ([cause, entry]) => `  ${cause}: ${entry.count} runs, ${entry.ms} ms, ${entry.elements} element styles`,
    ),
    'recalculation reasons (per element):',
    ...report.invalidations.reasons.map(([reason, count]) => `  ${String(count).padStart(7)}  ${reason}`),
    'invalidations scheduled by:',
    ...report.invalidations.scheduled.map(([what, count]) => `  ${String(count).padStart(7)}  ${what}`),
    '',
    'by source file:',
    ...report.byFile.map(
      (file) => `  ${String(file.ms).padStart(9)} ms  ${String(file.selectors).padStart(5)}  ${file.file}`,
    ),
    '',
    `top ${report.top.length} selectors:   ms   attempts  matches  rejects  source  selector`,
    ...report.top.map(
      (row) =>
        `${row.elapsedMs.toFixed(2).padStart(9)} ${String(row.attempts).padStart(9)} ${String(row.matches).padStart(8)} ${String(row.fastRejects).padStart(8)}  ${row.source}  ${row.selector.slice(0, 220)}`,
    ),
  ];
  return lines.join('\n');
}

/** Writes `selectors-<label>.json` and `.txt` into `out`. */
export function writeSelectorReport(out: string, label: string, report: SelectorReport): string {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `selectors-${label}.json`), JSON.stringify(report, null, 2));
  const text = formatSelectorReport(report);
  writeFileSync(join(out, `selectors-${label}.txt`), `${text}\n`);
  return text;
}
