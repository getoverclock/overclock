import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, gotoLabPage, launchLab, type LaunchOptions } from './browser';
import { assertOverclockRan } from './build-check';
import { labOrigin } from './paths';

const CONTEST_PATH = '/contest/2294';
const DEBRIEF_HINT_KEY = 'oc-contest-debrief:2294';
/** The API calls of the page come 2.1 s apart, so the last answer is in well before this. */
const WATCH_MS = 12_000;
const MAX_MOVE_PX = 1;
const MAX_LAYOUT_SHIFT = 0.02;

/**
 * The visits a person makes, in this order in one profile: nothing known; the debrief shown before; a contest that was
 * not opened before while the user's submissions are stored; and debriefs turned off, from outside the page, after a
 * visit that held room. Then the standings, whose own card also arrives late over native blocks, and last a person
 * without debriefs who opens the contest with nothing stored, so its counts and its lack of ratings are learned late.
 */
const VISITS = ['first', 'return', 'stored', 'off', 'standings', 'plain'] as const;
type Visit = (typeof VISITS)[number];

/** Where the native blocks stood during one frame, in page pixels. */
interface Frame {
  readonly t: number;
  readonly pageHeight: number;
  readonly table: number;
  /** The first native block under the problem table. */
  readonly under: number;
  /** From the bottom of the table to that block: what a card between them takes, whatever the table's own rows do. */
  readonly gap: number;
  /** The page is parsed and the images in the table are in. Until then Codeforces' own rows still grow. */
  readonly settled: boolean;
  /** The bottom of the last native block of the content column. */
  readonly columnEnd: number;
  /** The debrief closes the content column, so the page is taller and only the footer moved down. */
  readonly closing: boolean;
  /** Where the debrief is: nowhere, a shell that still loads, or filled. */
  readonly debrief: 'none' | 'loading' | 'shown';
}

export interface Recording {
  readonly loadAt: number;
  readonly parsedAt: number;
  readonly firstPaint: number;
  readonly frames: Frame[];
  readonly shifts: { t: number; value: number; moved: string[] }[];
}

/** Runs before the page's scripts, as text, because a compiled function would carry helpers the page does not have. */
const RECORD = `(() => {
  const log = { loadAt: 0, parsedAt: 0, firstPaint: 0, frames: [], shifts: [] };
  window.labDebriefLog = log;
  addEventListener('DOMContentLoaded', () => { log.parsedAt = Math.round(performance.now()); });
  // The last image of Codeforces takes its room in the first frame after the event, with the extension off too.
  addEventListener('load', () => { requestAnimationFrame(() => { log.loadAt = Math.round(performance.now()); }); });
  let last = '';
  let sawParsed = false;
  const top = (node) => Math.round((node.getBoundingClientRect().top + scrollY) * 10) / 10;
  const look = () => {
    requestAnimationFrame(look);
    const frame = document.querySelector('#pageContent > .datatable');
    const table = frame && frame.querySelector('table.problems, table.standings');
    let under = frame && frame.nextElementSibling;
    while (under && (under.closest('.oc') || under.getBoundingClientRect().height < 1)) under = under.nextElementSibling;
    if (!table || !under) return;
    const pageHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    const parts = [...document.querySelectorAll('.oc-debrief, .oc-debrief-foot, .oc-stand')];
    const column = [...document.querySelectorAll('#pageContent > *')].filter((node) => !node.closest('.oc'));
    const state = {
      pageHeight,
      table: top(table),
      under: top(under),
      gap: Math.round((under.getBoundingClientRect().top - table.getBoundingClientRect().bottom) * 10) / 10,
      settled: document.readyState !== 'loading' && [...table.querySelectorAll('img')].every((image) => image.complete),
      columnEnd: Math.max(...column.map((node) => Math.round(node.getBoundingClientRect().bottom + scrollY))),
      closing: document.querySelector('#pageContent > .oc-debrief--end') !== null,
      debrief: parts.length === 0 ? 'none' : parts.some((part) => part.getAttribute('aria-busy') === 'true') ? 'loading' : 'shown',
    };
    const key = JSON.stringify(state);
    const parsed = log.parsedAt > 0;
    if (key !== last || parsed !== sawParsed) log.frames.push({ t: Math.round(performance.now()), ...state });
    last = key;
    sawParsed = parsed;
  };
  requestAnimationFrame(look);
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (entry.name === 'first-contentful-paint') log.firstPaint = Math.round(entry.startTime);
  }).observe({ type: 'paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) log.shifts.push({
      t: Math.round(entry.startTime),
      value: entry.value,
      moved: entry.sources.map((source) => {
        const node = source.node && (source.node.nodeType === 1 ? source.node : source.node.parentElement);
        const name = node ? node.localName + (node.id ? '#' + node.id : '') + [...node.classList].map((c) => '.' + c).join('') : '?';
        return name + ' y ' + Math.round(source.previousRect.y) + ' to ' + Math.round(source.currentRect.y);
      }),
    });
  }).observe({ type: 'layout-shift', buffered: true });
})()`;

export interface DebriefVisitResult {
  readonly theme: string;
  readonly throttle: number;
  readonly width: number;
  readonly visit: Visit;
  readonly ok: boolean;
  readonly problems: readonly string[];
  readonly firstPaint: number;
  readonly loadAt: number;
  /** When the filled debrief was first drawn. */
  readonly debriefAt: number | null;
  /** The first painted frame with a complete table in Classic, else the first frame of the parsed page. */
  readonly base: Frame | undefined;
  readonly atEnd: Frame | undefined;
  /** Since the base frame. */
  readonly layoutShift: number;
  /** Over the whole load, the skin's own moves included. */
  readonly pageLayoutShift: number;
  readonly shifts: Recording['shifts'];
  readonly requests: readonly string[];
}

/**
 * The frame a recording is measured from. In Classic it is the first painted one whose native table is complete:
 * Codeforces' images make its rows 9 px taller when they arrive, with the extension off too. A palette look sets the page's heading and
 * table columns once the page is parsed, which can be after the first paint and moves blocks without any debrief, so
 * there it is the first frame after that.
 */
function baseFrame({ frames, firstPaint, parsedAt }: Recording, classic: boolean): Frame | undefined {
  const painted = frames.filter((frame) => frame.t <= firstPaint).at(-1) ?? frames[0];
  if (!painted) return undefined;
  if (classic) return frames.find((frame) => frame.t >= painted.t && frame.settled) ?? painted;
  const laidOut = frames.find((frame) => frame.t >= parsedAt) ?? frames.at(-1);
  return laidOut && laidOut.t > painted.t ? laidOut : painted;
}

/** Layout shift from the first change after the base frame on. */
function shiftSince(base: Frame, { frames, shifts }: Recording): number {
  const next = frames.find((frame) => frame.t > base.t)?.t ?? Infinity;
  return shifts.reduce((sum, { t, value }) => (t >= next ? sum + value : sum), 0);
}

/** What is wrong with a recording: a native block or the page's own height that changed after it was painted. */
export function movedAfterPaint(
  recording: Recording,
  classic: boolean,
  expected: 'shown' | 'none' = 'shown',
): string[] {
  const { frames, loadAt } = recording;
  const base = baseFrame(recording, classic);
  if (!base) return ['the problem table was never drawn'];
  // Codeforces' own images change the footer until the load event, with the extension off too.
  const loaded = frames.filter((frame) => frame.t <= Math.max(loadAt, base.t)).at(-1) ?? base;
  const problems: string[] = [];
  // A card between the blocks shows here from the first paint on, also while the native table still grows.
  const painted = classic ? (frames.filter((frame) => frame.t <= recording.firstPaint).at(-1) ?? base) : base;
  const largestMove = (from: Frame, part: 'table' | 'under' | 'gap' | 'columnEnd' | 'pageHeight'): number =>
    Math.max(
      ...frames
        .filter((frame) => frame.t >= from.t && !(part === 'pageHeight' && frame.closing))
        .map((frame) => Math.abs(frame[part] - from[part])),
    );
  for (const [part, from, words] of [
    ['table', painted, 'the table moved'],
    ['gap', painted, 'the space under the table changed'],
    ['under', base, 'the first native block under the table moved'],
    ['columnEnd', loaded, 'the end of the native content column moved'],
    ['pageHeight', loaded, 'the page height changed without a debrief card at the column end'],
  ] as const) {
    const move = largestMove(from, part);
    if (move > MAX_MOVE_PX) problems.push(`${words} by ${String(Math.round(move))} px`);
  }
  if (expected === 'none' && frames.some((frame) => frame.debrief !== 'none')) {
    problems.push('a debrief or room for one while debriefs are off');
  } else if (frames.at(-1)?.debrief !== expected) problems.push('no filled card at the end');
  const shift = shiftSince(base, recording);
  if (shift > MAX_LAYOUT_SHIFT) problems.push(`layout shift ${shift.toFixed(4)} is over ${String(MAX_LAYOUT_SHIFT)}`);
  return problems;
}

/**
 * Saves the theme in the profile, because the background registers the skin's stylesheets only for the saved theme: a
 * theme that only the address names gets them after the first paint, a move that no user has.
 */
async function saveTheme(context: BrowserContext, theme: string): Promise<void> {
  if (theme === 'classic') return;
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const registered = await worker.evaluate(`(async () => {
    await chrome.storage.sync.set({ settings: { theme: ${JSON.stringify(theme)} } });
    for (let attempt = 0; attempt < 50; attempt++) {
      if ((await chrome.scripting.getRegisteredContentScripts({ ids: ['oc-skin'] })).length > 0) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
  })()`);
  if (!registered) throw new Error(`the skin of ${theme} was not registered`);
}

/** Turns the switch off as the popup does, with no Codeforces page open that could clear what it remembers. */
async function turnDebriefsOff(context: BrowserContext): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(`chrome.storage.sync.get('settings').then(({ settings }) =>
    chrome.storage.sync.set({ settings: { ...settings, debrief: false } }))`);
}

async function forgetAnswers(context: BrowserContext): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(`chrome.storage.local.get(null).then((all) =>
    chrome.storage.local.remove(Object.keys(all).filter((key) => key.startsWith('cache:'))))`);
}

async function record(
  context: BrowserContext,
  options: { theme: string; throttle: number; width: number; visit: Visit; apiDelayMs: number; shots: string },
): Promise<DebriefVisitResult> {
  const { theme, throttle, width, visit } = options;
  const page: Page = await context.newPage();
  const requests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/')) requests.push(url.pathname.slice('/api/'.length));
  });
  await page.route(/\/api\//, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, options.apiDelayMs));
    await route.continue().catch(() => undefined);
  });
  await page.addInitScript(RECORD);
  if (visit === 'stored') {
    await page.addInitScript(`localStorage.removeItem(${JSON.stringify(DEBRIEF_HINT_KEY)})`);
  }
  if (throttle > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }
  if (visit === 'off') await turnDebriefsOff(context);
  if (visit === 'plain') {
    await forgetAnswers(context);
    await page.addInitScript('localStorage.clear()');
  }
  const url = new URL(visit === 'standings' ? `${CONTEST_PATH}/standings` : CONTEST_PATH, labOrigin());
  url.searchParams.set('oc-theme', theme);
  const label = `${theme}-${String(width)}-x${String(throttle)}-${visit}`;
  await gotoLabPage(page, url, 90_000);
  await assertOverclockRan(page);
  // The window only: a full page capture resizes the page, which would count as a move.
  await page.screenshot({ path: join(options.shots, `${label}-load.png`) });
  await page.waitForTimeout(WATCH_MS);
  const log = await page.evaluate(() => (window as unknown as { labDebriefLog: Recording }).labDebriefLog);
  await page.screenshot({ path: join(options.shots, `${label}-end.png`), fullPage: true });
  await page.close();
  const problems = movedAfterPaint(log, theme === 'classic', visit === 'off' || visit === 'plain' ? 'none' : 'shown');
  const base = baseFrame(log, theme === 'classic');
  return {
    theme,
    throttle,
    width,
    visit,
    ok: problems.length === 0,
    problems,
    firstPaint: log.firstPaint,
    loadAt: log.loadAt,
    debriefAt: log.frames.find((frame) => frame.debrief === 'shown')?.t ?? null,
    base,
    atEnd: log.frames.at(-1),
    layoutShift: base ? shiftSince(base, log) : 0,
    pageLayoutShift: log.shifts.reduce((sum, { value }) => sum + value, 0),
    shifts: log.shifts,
    requests,
  };
}

/**
 * The debrief of a contest arrives seconds after the page, so it must not move what a person is reading. Opens a contest
 * the user took part in on each kind of visit, with slow API answers, and fails when a native block moves or the page
 * height changes after the first paint. Only a card that closes the content column may make the page taller, because
 * nothing but the footer follows it.
 */
export async function debriefShiftCheck(options: {
  readonly launch: LaunchOptions;
  readonly themes: readonly string[];
  readonly throttles: readonly number[];
  readonly widths: readonly number[];
  readonly out: string;
}): Promise<{ ok: boolean; results: DebriefVisitResult[] }> {
  await ensureMirror();
  mkdirSync(options.out, { recursive: true });
  const results: DebriefVisitResult[] = [];
  for (const theme of options.themes) {
    for (const width of options.widths) {
      for (const throttle of options.throttles) {
        const viewport = { width, height: options.launch.viewport.height };
        const lab = await launchLab({ ...options.launch, viewport, userSettings: false });
        try {
          await saveTheme(lab.context, theme);
          for (const visit of VISITS) {
            const page = { theme, throttle, width, visit, apiDelayMs: 500, shots: options.out };
            results.push(await record(lab.context, page));
          }
        } finally {
          await lab.close();
        }
      }
    }
  }
  writeFileSync(join(options.out, 'debrief-shift.json'), JSON.stringify(results, null, 1));
  return { ok: results.every((result) => result.ok), results };
}

/** One line per visit, for a person. */
export function formatDebriefShift(results: readonly DebriefVisitResult[]): string {
  return results
    .map((r) => {
      const from = r.base;
      const to = r.atEnd;
      const moved = (part: 'table' | 'under' | 'pageHeight'): string =>
        `${part} ${String(from?.[part] ?? '?')} to ${String(to?.[part] ?? '?')}`;
      return `${r.ok ? 'ok  ' : 'FAIL'} ${r.theme} ${String(r.width)} x${String(r.throttle)} ${r.visit}: paint ${String(r.firstPaint)} load ${String(r.loadAt)} debrief ${String(r.debriefAt)} ms; ${moved('table')}, ${moved('under')}, ${moved('pageHeight')}; shift ${r.layoutShift.toFixed(4)} of ${r.pageLayoutShift.toFixed(4)}; ${String(r.requests.length)} requests (${r.requests.join(', ')})${r.problems.map((problem) => `\n       ${problem}`).join('')}`;
    })
    .join('\n');
}
