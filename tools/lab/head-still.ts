import { gotoLabPage, launchLab, type LaunchOptions } from './browser';
import { assertOverclockRan } from './build-check';
import { resolvePagePath, selectLabPages } from './pages';
import { labOrigin, readFixtureIndex } from './paths';

/** One state of the page's top, sampled in an animation frame and kept only when it differs from the one before. */
interface Frame {
  readonly ms: number;
  /** Top edge of each watched block in the document. */
  readonly tops: Readonly<Record<string, number>>;
  /** Height of the Codeforces user box while it is visible, else 0. */
  readonly native: number;
  readonly card: boolean;
}

interface Watched {
  readonly frames: readonly Frame[];
  readonly shift: number;
  readonly shifted: readonly string[];
}

interface HeadRun {
  readonly page: string;
  readonly card: string;
  readonly rate: number;
  readonly loads: number;
  /** Loads in which a watched block moved or the Codeforces user box was painted. */
  readonly bad: number;
  /** Largest layout shift score of one load. */
  readonly maxShift: number;
  readonly faults: readonly string[];
  /** Every layout shift with its first sources. A web font that arrives late shows here too, and is no fault. */
  readonly shifts: readonly string[];
}

export interface HeadStillOptions {
  readonly launch: LaunchOptions;
  readonly theme: string;
  readonly pages: readonly string[];
  readonly cards: readonly string[];
  readonly rates: readonly number[];
  readonly loads: number;
}

const WATCHED = {
  graph: '.roundbox:has(> #usersRatingGraphPlaceholder), .roundbox:has(> .userbox) ~ .roundbox',
  activity: '._UserActivityFrame_frame',
  'first section': '.oc-pi [data-sec]',
};
const CARD = '#oc-profile-hero';
const TOTAL_MS = 180_000;

/** Runs in the page before its own scripts. A string, because tsx would add helpers that the page does not have. */
const watchScript = (card: string): string => `
  sessionStorage.setItem('oc-dev-oc-pc', ${JSON.stringify(card)});
  globalThis.__head = { frames: [], shift: 0, shifted: [] };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      __head.shift += entry.value;
      if (entry.value < 0.0005) continue;
      for (const { node, previousRect: from, currentRect: to } of entry.sources) {
        const box = node && (node.nodeType === 1 ? node : node.parentElement);
        const name = box ? box.tagName.toLowerCase() + (box.id ? '#' + box.id : '.' + String(box.className).split(' ')[0]) : 'gone';
        const size = (rect) => [rect.x, rect.y, rect.width, rect.height].map(Math.round).join(' ');
        __head.shifted.push(entry.value.toFixed(4) + ' ' + name + ' ' + size(from) + ' to ' + size(to));
      }
    }
  }).observe({ type: 'layout-shift', buffered: true });
  let last = '';
  const sample = () => {
    const tops = {};
    for (const [name, selector] of Object.entries(${JSON.stringify(WATCHED)})) {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      if (rect?.height) tops[name] = Math.round((rect.top + scrollY) * 10) / 10;
    }
    const box = document.querySelector('.roundbox:has(> .userbox)');
    const native = box?.checkVisibility({ visibilityProperty: true }) ? Math.round(box.getBoundingClientRect().height) : 0;
    const state = { tops, native, card: Boolean(document.querySelector('${CARD}')?.getClientRects().length) };
    const text = JSON.stringify(state);
    if (text !== last) __head.frames.push({ ms: Math.round(performance.now()), ...state });
    last = text;
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);`;

/** What moved between frames, in words. */
function faultsOf({ frames }: Watched): string[] {
  const faults: string[] = [];
  const last: Record<string, number> = {};
  for (const { ms, tops, native } of frames) {
    if (native) faults.push(`Codeforces box painted, ${String(native)} px high, at ${String(ms)} ms`);
    for (const [name, top] of Object.entries(tops)) {
      const before = last[name];
      if (before !== undefined && Math.abs(before - top) > 0.5) {
        faults.push(`${name} moved ${String(before)} to ${String(top)} at ${String(ms)} ms`);
      }
      last[name] = top;
    }
  }
  const end = frames.at(-1);
  if (!end?.card) faults.push('the card was never drawn');
  if (end?.tops.graph === undefined) faults.push('the rating graph was never drawn');
  if (end?.tops['first section'] === undefined) faults.push('no section was drawn');
  return faults;
}

/**
 * Loads profiles at several processor speeds and samples every frame: the rating graph, the activity and the first
 * section keep their place from the frame that first has them, and the Codeforces user box is never painted (D156).
 */
export async function headStillCheck(
  options: HeadStillOptions,
): Promise<{ ok: boolean; loads: number; runs: HeadRun[] }> {
  const { vars } = readFixtureIndex();
  const runs: HeadRun[] = [];
  const lab = await launchLab(options.launch);
  try {
    for (const { id, path, label } of selectLabPages(options.pages)) {
      const url = new URL(resolvePagePath({ id, path, label }, vars), labOrigin());
      url.searchParams.set('oc-theme', options.theme);
      for (const card of options.cards) {
        for (const rate of options.rates) {
          const loads: { faults: string[]; shift: number; shifted: readonly string[] }[] = [];
          for (let load = 0; load < options.loads; load += 1) {
            const page = await lab.context.newPage();
            await page.addInitScript(watchScript(card));
            const devtools = await lab.context.newCDPSession(page);
            await devtools.send('Emulation.setCPUThrottlingRate', { rate });
            await gotoLabPage(page, url, TOTAL_MS);
            await assertOverclockRan(page);
            await page.waitForSelector(WATCHED['first section'], { timeout: 60_000 }).catch(() => undefined);
            await page.waitForTimeout(1500);
            const watched = await page.evaluate(() => (globalThis as unknown as { __head: Watched }).__head);
            loads.push({ faults: faultsOf(watched), shift: watched.shift, shifted: watched.shifted });
            await page.close();
          }
          runs.push({
            page: id,
            card,
            rate,
            loads: loads.length,
            bad: loads.filter(({ faults }) => faults.length).length,
            maxShift: Number(Math.max(...loads.map(({ shift }) => shift)).toFixed(4)),
            faults: [...new Set(loads.flatMap(({ faults }) => faults))].slice(0, 6),
            shifts: [...new Set(loads.flatMap(({ shifted }) => shifted))].slice(0, 6),
          });
        }
      }
    }
  } finally {
    await lab.close();
  }
  return {
    ok: runs.every(({ bad }) => !bad),
    loads: runs.reduce((sum, run) => sum + run.loads, 0),
    runs,
  };
}
