import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

/**
 * The pages the check loads without `--pages`: three with a filter bar above their table, a new and a solved problem,
 * the contest list, three with a table and no bar, and the pages whose rows, form or text once moved (D206).
 */
export const STILL_CHECK_PAGES = [
  'contest',
  'contest-standings',
  'problemset',
  'contest-status',
  'contest-my',
  'problemset-status',
  'submissions',
  'problem',
  'problem-easy',
  'contests',
  'talks',
  'favourites',
  'ratings',
  'ratings-country',
  'ratings-city',
  'ratings-organization',
  'gyms',
  'groups',
  'settings',
  'help',
  'friends',
  'user-contests',
] as const;

/** The second rate shows frames between two steps of a load that a fast machine draws as one. */
const CPU_RATES = [1, 6];
const DEFAULT_RUNS = 5;
/** Loaded after the width of the viewport unless `widths` names others: a bar takes more rows there (D206). */
const NARROW_WIDTHS = [1024, 360];
/** A move in a narrow window came in every load and at both rates, so fewer loads find it. */
const NARROW_RUNS = 2;
/** A smaller step is rounding, not a move. */
const SMALLEST_MOVE = 0.5;

/** Where each watched edge is, in px of the document: one entry per frame in which it is not where it was. */
export type EdgeTrack = readonly { readonly at: number; readonly px: number; readonly inWindow: boolean }[];

/** The faults of the loads, without the edges that Codeforces' own page moves too: Classic may not hold them still. */
export function faultsOfLoads(
  loads: readonly Readonly<Record<string, EdgeTrack>>[],
  native: readonly Readonly<Record<string, EdgeTrack>>[] = [],
): string[] {
  const alsoNative = new Set(
    native.flatMap((tracks) =>
      Object.entries(tracks).flatMap(([edge, track]) => (movedEdges({ [edge]: track }).length ? [edge] : [])),
    ),
  );
  return loads.flatMap((tracks, run) =>
    Object.entries(tracks).flatMap(([edge, track]) =>
      alsoNative.has(edge) ? [] : movedEdges({ [edge]: track }).map((move) => `load ${run + 1}: ${move}`),
    ),
  );
}

/** Lists every move of an edge after the frame that first drew it, except a move that is outside the window all the way. */
export function movedEdges(tracks: Readonly<Record<string, EdgeTrack>>): string[] {
  return Object.entries(tracks).flatMap(([edge, track]) =>
    track.slice(1).flatMap(({ at, px, inWindow }, index) => {
      const before = track[index];
      if (!before || Math.abs(px - before.px) < SMALLEST_MOVE || !(inWindow || before.inWindow)) return [];
      return [`${edge} moved from ${before.px} to ${px} px at ${Math.round(at)} ms`];
    }),
  );
}

/**
 * Runs before the page's own scripts. The table is read, not its frame: the frame can stay while its rows move. A
 * string, because tsx wraps named functions in a helper the page does not have.
 */
const RECORD = `(() => {
  if (window !== top) return;
  const store = (window.ocStill = { tracks: {}, shift: 0 });
  const shown = (selector) => [...document.querySelectorAll(selector)].find((element) =>
    element.getClientRects().length > 0 && element.checkVisibility({ visibilityProperty: true }));
  const note = (at, edge, element, px) => {
    const track = (store.tracks[edge] ??= []);
    const rounded = Math.round(px * 10) / 10;
    if (track.at(-1)?.px !== rounded) track.push({ at, px: rounded, inWindow: element.getBoundingClientRect().top < innerHeight });
  };
  const watch = () => {
    const at = performance.now();
    const table = shown('#pageContent .datatable table');
    if (table) note(at, 'table top', table, table.getBoundingClientRect().top + scrollY);
    const lowRow = table?.rows[4];
    if (lowRow?.checkVisibility()) note(at, 'fifth row top', lowRow, lowRow.getBoundingClientRect().top + scrollY);
    const photo = shown('#pageContent .userbox > .right-frame');
    if (photo) {
      note(at, 'photo left', photo, photo.getBoundingClientRect().left);
      note(at, 'photo top', photo, photo.getBoundingClientRect().top + scrollY);
    }
    const form = shown('#settings-form');
    if (form) note(at, 'settings form top', form, form.getBoundingClientRect().top + scrollY);
    const box = shown('#sidebar > .sidebox');
    if (box) note(at, 'first aside box top', box, box.getBoundingClientRect().top + scrollY);
    const title = box?.querySelector('.caption');
    if (title) note(at, 'first aside title top', title, title.getBoundingClientRect().top + scrollY);
    const heading = shown('#pageContent .topic > .title, .problem-statement > .header > .title');
    if (heading) {
      note(at, 'title left', heading, heading.getBoundingClientRect().left);
      note(at, 'title right', heading, heading.getBoundingClientRect().right);
    }
    const tools = shown('.oc-problem-head__tools');
    if (tools) note(at, 'problem head tools left', tools, tools.getBoundingClientRect().left);
    const more = shown('.oc-nav > .oc-nav__more');
    if (more) note(at, 'More button left', more, more.getBoundingClientRect().left);
    const samples = shown('.oc-side-samples');
    const code = samples && shown('.oc-submit .oc-editor-card');
    if (samples) note(at, 'samples bottom', samples, samples.getBoundingClientRect().bottom);
    if (code) note(at, 'code box top', code, code.getBoundingClientRect().top);
    const row = shown('table.problems tr:has(> td.id), .oc-practice__row[data-row="problem"]');
    const id = row?.querySelector('td.id > a, .oc-practice__key');
    const name = row?.querySelector('td.id + td a, .oc-practice__title');
    // In Classic the table is Codeforces' own, and its first column grows with the rows that arrive.
    if (id && name && document.documentElement.hasAttribute('data-oc-ds')) {
      note(at, 'problem ID left', id, id.getBoundingClientRect().left);
    }
    // In Plain the ID column is as wide as its longest text, so the names move when a longer ID is parsed.
    if (id && name && document.documentElement.dataset.ocProblemId === 'tile') {
      note(at, 'problem name left', name, name.getBoundingClientRect().left);
      const plain = [...document.querySelectorAll('td.id + td, .oc-practice__key')].filter((cell) =>
        !(cell.matches('td') ? cell.previousElementSibling : cell).querySelector('.oc-problem-tile')).length;
      note(at, 'problem IDs without a tile', id, plain);
    }
    requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (!entry.hadRecentInput) store.shift += entry.value;
  }).observe({ type: 'layout-shift', buffered: true });
})();`;

/** Every part of the problem head and of the title row that ends past the right edge of the window. */
const PAST_THE_WINDOW = `[...document.querySelectorAll(
    '.oc-problem-head *, .problem-statement > .header, .problem-statement > .header *, .oc-timer-slot')]
  .filter((part) => part.checkVisibility({ visibilityProperty: true }) && part.getBoundingClientRect().width > 0 &&
    part.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
  .map((part) => (part.getAttribute('class') ?? part.localName) + ' ends at ' +
    Math.round(part.getBoundingClientRect().right) + ' px, past the window')`;

interface StillLoad {
  readonly tracks: Record<string, EdgeTrack>;
  readonly shift: number;
  readonly past: readonly string[];
}

async function recordLoad(
  context: BrowserContext,
  path: string,
  theme: string,
  cpu: number,
  width?: number,
): Promise<StillLoad> {
  let tab: Page | undefined;
  try {
    const { page } = await openLabPage(context, path, theme, async (blank) => {
      tab = blank;
      if (width) await blank.setViewportSize({ width, height: blank.viewportSize()?.height ?? 900 });
      await blank.addInitScript(RECORD);
      const session = await context.newCDPSession(blank);
      await session.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    });
    const past = (await page.evaluate(PAST_THE_WINDOW)) as string[];
    return { ...((await page.evaluate('window.ocStill')) as Omit<StillLoad, 'past'>), past };
  } finally {
    await tab?.close();
  }
}

export interface StillCheckOptions {
  readonly launch: LaunchOptions;
  readonly themes: readonly string[];
  readonly pages?: readonly string[];
  readonly runs?: number;
  /** Window widths in px, all with `runs` loads; by default the viewport's, then 1024 and 360 px with fewer loads. */
  readonly widths?: readonly number[];
  /** Saved before the first load: the form of problem IDs (D179). */
  readonly problemId?: 'tile' | 'plain';
  /** Loads every page at the narrow reading width. */
  readonly isNarrow?: boolean;
  /** Loads problems in Desk with this saved share for the samples; `null` is the default (D202). */
  readonly deskSamples?: number | null;
}

/** Saves settings through the bridge of a lab build, on `path`, whose page leaves their copies for the first paint. */
async function saveSettingsOn(context: BrowserContext, path: string, patch: object): Promise<void> {
  const { page } = await openLabPage(context, path, 'overclock-dark');
  await page.evaluate(
    `new Promise((done) => {
      addEventListener('message', ({ data }) => data?.type === 'oc-dev-settings-ok' && setTimeout(done, 300));
      postMessage({ type: 'oc-dev-settings', patch: ${JSON.stringify(patch)} }, '*');
    })`,
  );
  await page.close();
}

/**
 * Fails when the table, the first aside box or the tools of the problem head are not in the same place in every frame
 * from the one that first draws them (D159), or when a part of the problem head ends past the window (D204). In Classic,
 * which has the fixed width of Codeforces, an edge counts only when the page without Overclock holds it still. Those
 * loads are kept for all pages, because Codeforces moves some edges in one load of three, by its header.
 */
export async function firstPaintStillCheck(options: StillCheckOptions): Promise<Record<string, unknown>> {
  await ensureMirror();
  const { vars } = readFixtureIndex();
  const results = [];
  const lab = await launchLab(options.launch);
  const native = options.themes.includes('classic')
    ? await launchLab({ ...options.launch, extension: false, keepProfile: false })
    : null;
  const widths = options.widths ?? [options.launch.viewport.width, ...NARROW_WIDTHS];
  const runs = options.runs ?? DEFAULT_RUNS;
  const runsAt = (width: number): number =>
    options.widths || options.runs || width === options.launch.viewport.width ? runs : NARROW_RUNS;
  const nativeTracks: StillLoad['tracks'][] = [];
  try {
    if (options.problemId) await saveSettingsOn(lab.context, '/problemset', { problemId: options.problemId });
    if (options.deskSamples !== undefined)
      await saveSettingsOn(lab.context, '/problemset/problem/4/A', {
        problemLayout: 'desk',
        problemSamplesRatio: options.deskSamples,
      });
    for (const page of selectLabPages(options.pages ?? STILL_CHECK_PAGES)) {
      for (const theme of options.themes) {
        for (const cpu of CPU_RATES) {
          for (const width of widths) {
            const path = resolvePagePath(page, vars);
            const load = async (context: BrowserContext, address: string, rate = cpu): Promise<StillLoad[]> => {
              const loads: StillLoad[] = [];
              for (let run = 0; run < runsAt(width); run++)
                loads.push(await recordLoad(context, address, theme, rate, width));
              return loads;
            };
            const loads = await load(lab.context, `${path}${options.isNarrow ? '#oc-reading=narrow' : ''}`);
            const isClassic = theme === 'classic';
            let faults = faultsOfLoads(loads.map(({ tracks }) => tracks));
            if (isClassic && native && faults.length) {
              // Codeforces' own late moves show in few loads at full speed and in most with a slowed CPU.
              const slowest = Math.max(...CPU_RATES);
              nativeTracks.push(...(await load(native.context, path, slowest)).map(({ tracks }) => tracks));
              faults = faultsOfLoads(
                loads.map(({ tracks }) => tracks),
                nativeTracks,
              );
            }
            if (!isClassic) faults.push(...new Set(loads.flatMap(({ past }) => past)));
            results.push({
              page: page.id,
              theme,
              cpu,
              width,
              faults,
              edges: Object.keys(loads[0]?.tracks ?? {}),
              shifts: loads.map(({ shift }) => Math.round(shift * 10_000) / 10_000),
            });
          }
        }
      }
    }
  } finally {
    await lab.close();
    await native?.close();
  }
  return { ok: results.every(({ faults }) => faults.length === 0), pages: results };
}
