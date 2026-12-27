import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type CDPSession } from 'playwright';

import { buildDir, ensureMirror, launchLab, type LaunchOptions, openLabPage } from './browser';
import { type BuildSpreads, interleavedRuns, toSpreads } from './compare';
import { labOrigin } from './paths';
import { positionAt, readSourceLines, shortSource } from './script-profile';

const CONTENT_SCRIPT = 'content-scripts/codeforces.js';
const TRACE_CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.stack',
];
const RESIZE_SETTLE_MS = 600;

/** A JavaScript frame of a trace event's stack. Lines and columns are one-based. */
export interface TraceFrame {
  readonly functionName: string;
  readonly url: string;
  readonly lineNumber: number;
  readonly columnNumber: number;
}

export interface TraceEvent {
  readonly name: string;
  readonly ph: string;
  readonly pid: number;
  readonly tid: number;
  readonly dur?: number;
  readonly args?: { readonly beginData?: { readonly stackTrace?: readonly TraceFrame[]; readonly url?: string } };
}

export interface LayoutCount {
  layoutMs: number;
  styleMs: number;
  forcedLayouts: number;
  forcedLayoutMs: number;
  forcedStyles: number;
  forcedStyleMs: number;
  /** Milliseconds of forced layout and style, by the first Overclock source file on the stack, else the page script. */
  byFile: Record<string, number>;
}

/**
 * Sums the layout (`Layout`) and style (`UpdateLayoutTree`) work of the page's main thread. An event that carries a
 * JavaScript stack was forced by a script that read layout before the frame; it is billed to the first frame that
 * `fileOf` places in Overclock's sources, else to the top frame.
 */
export function countLayouts(
  events: readonly TraceEvent[],
  main: { pid: number; tid: number },
  fileOf: (frame: TraceFrame) => { file: string; own: boolean },
): LayoutCount {
  const count: LayoutCount = {
    layoutMs: 0,
    styleMs: 0,
    forcedLayouts: 0,
    forcedLayoutMs: 0,
    forcedStyles: 0,
    forcedStyleMs: 0,
    byFile: {},
  };
  for (const event of events) {
    if (event.ph !== 'X' || event.pid !== main.pid || event.tid !== main.tid) continue;
    const isLayout = event.name === 'Layout';
    if (!isLayout && event.name !== 'UpdateLayoutTree') continue;
    const ms = (event.dur ?? 0) / 1000;
    if (isLayout) count.layoutMs += ms;
    else count.styleMs += ms;
    const stack = event.args?.beginData?.stackTrace ?? [];
    if (!stack.length) continue;
    if (isLayout) {
      count.forcedLayouts++;
      count.forcedLayoutMs += ms;
    } else {
      count.forcedStyles++;
      count.forcedStyleMs += ms;
    }
    const files = stack.map(fileOf);
    const owner = files.find((frame) => frame.own) ?? files[0];
    const file = owner?.file ?? '(no frame)';
    count.byFile[file] = (count.byFile[file] ?? 0) + ms;
  }
  return count;
}

function sourceFileOf(build: string): (frame: TraceFrame) => { file: string; own: boolean } {
  const mapFile = join(buildDir(build), `${CONTENT_SCRIPT}.map`);
  if (!existsSync(mapFile)) throw new Error(`no ${mapFile}: build with OC_LAB_SOURCEMAP=1 pnpm lab build ${build}`);
  const { sources, lines } = readSourceLines(readFileSync(mapFile, 'utf8'));
  return (frame) => {
    if (!frame.url.endsWith(CONTENT_SCRIPT)) {
      return { file: `page ${frame.url.replace(/^.*\//, '').replace(/\?.*$/, '') || '(inline)'}`, own: false };
    }
    const at = positionAt(lines, sources, frame.lineNumber - 1, frame.columnNumber - 1);
    return { file: at ? shortSource(at.source) : 'content script, unmapped', own: true };
  };
}

/** Starts a trace of the timeline with JavaScript stacks; the returned function ends it and gives its events. */
async function startTrace(session: CDPSession): Promise<() => Promise<TraceEvent[]>> {
  const events: TraceEvent[] = [];
  const collect = (data: { value: object[] }): void => {
    events.push(...(data.value as TraceEvent[]));
  };
  session.on('Tracing.dataCollected', collect);
  await session.send('Tracing.start', {
    transferMode: 'ReportEvents',
    traceConfig: { includedCategories: TRACE_CATEGORIES },
  });
  return async () => {
    const complete = new Promise((done) => session.once('Tracing.tracingComplete', done));
    await session.send('Tracing.end');
    await complete;
    session.off('Tracing.dataCollected', collect);
    return events;
  };
}

function mainThread(events: readonly TraceEvent[]): { pid: number; tid: number } {
  const parse =
    events.find((event) => event.name === 'ParseHTML' && event.args?.beginData?.url?.startsWith(labOrigin())) ??
    events.find((event) => event.name === 'ParseHTML');
  if (!parse) throw new Error('the trace holds no ParseHTML event of the page');
  return { pid: parse.pid, tid: parse.tid };
}

function addCount(measures: Record<string, number[]>, prefix: string, count: LayoutCount): void {
  const { byFile, ...totals } = count;
  for (const [name, value] of Object.entries(totals)) (measures[`${prefix} ${name}`] ??= []).push(value);
  for (const [file, ms] of Object.entries(byFile)) (measures[`${prefix} forced ms, ${file}`] ??= []).push(ms);
}

/**
 * Traces the load of `path` once per build per run, in `interleavedRuns` order and each in a fresh browser, and
 * with `resizeTo` also a window resize to that width. Returns per build the spread of layout and style work, of the
 * part that scripts forced, and of the forced part per source file. Needs builds made with `OC_LAB_SOURCEMAP=1`.
 */
export async function measureForcedLayouts(options: {
  launch: LaunchOptions;
  builds: readonly string[];
  path: string;
  theme: string;
  runs: number;
  resizeTo?: number;
}): Promise<BuildSpreads> {
  const fileOf = Object.fromEntries(options.builds.map((build) => [build, sourceFileOf(build)]));
  await ensureMirror();
  const collected: Record<string, Record<string, number[]>> = {};
  for (const order of interleavedRuns(options.builds, options.runs)) {
    for (const build of order) {
      const files = fileOf[build];
      if (!files) continue;
      const lab = await launchLab({ ...options.launch, build });
      try {
        let session: CDPSession | undefined;
        let stop: (() => Promise<TraceEvent[]>) | undefined;
        const { page } = await openLabPage(
          lab.context,
          options.path,
          options.theme,
          async (blank) => {
            session = await lab.context.newCDPSession(blank);
            stop = await startTrace(session);
          },
          { wait: 'quiet' },
        );
        if (!session || !stop) throw new Error('no DevTools session');
        const loadEvents = await stop();
        const main = mainThread(loadEvents);
        const measures = (collected[build] ??= {});
        addCount(measures, 'load', countLayouts(loadEvents, main, files));
        const resizeTo = options.resizeTo;
        if (resizeTo) {
          const stopResize = await startTrace(session);
          await page.setViewportSize({ width: resizeTo, height: page.viewportSize()?.height ?? 900 });
          await page.waitForTimeout(RESIZE_SETTLE_MS);
          addCount(measures, 'resize', countLayouts(await stopResize(), main, files));
        }
      } finally {
        await lab.close();
      }
    }
  }
  return toSpreads(collected);
}
