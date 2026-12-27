import type { BrowserContext, Page } from 'playwright';
import { PNG } from 'pngjs';

import { TAB_LIGHTS } from '../../src/themes/bar-styles';
import { saveSettings } from './bar-style';
import { ensureMirror, launchLab, openLabPage } from './browser';

/** How much of the ground a pixel covers, 0 to 1, by row and then by column. */
export type AlphaRows = readonly (readonly number[])[];

export interface LightShape {
  /** The largest difference between two neighbouring pixels on the row of the label. */
  readonly step: number;
  /** The most rows in a line on which one side of the light stands at the same place, within 1 px. */
  readonly straight: number;
  /** The strongest pixel on the row of the label and of the whole light. */
  readonly atLabel: number;
  readonly peak: number;
}

/** A side that changes by more of the light per pixel than this reads as an edge. */
const STEP_LIMIT = 0.05;
/** A side that stands still for more of the height of the bar than this reads as a vertical line. */
const STRAIGHT_LIMIT = 0.35;
/** Fewer than 5 of 255 on the whole row: no light stands there, so it has no side there. */
const NOTHING = 0.02;

/** Where the row reaches `level` first, between two pixels; null when it never does. */
function crossing(row: readonly number[], level: number): number | null {
  const at = row.findIndex((alpha) => alpha >= level);
  if (at <= 0) return at === 0 ? 0 : null;
  const [before, after] = [row[at - 1] ?? 0, row[at] ?? 0];
  return at - (after - level) / (after - before);
}

/** The rows in a line, at most, whose place stays within 1 px of the first of them. */
function longestStandstill(places: readonly (number | null)[]): number {
  let longest = 0;
  for (const [start, place] of places.entries()) {
    if (place === null) continue;
    let end = start;
    while (end < places.length && Math.abs((places[end] ?? Infinity) - place) <= 1) end++;
    longest = Math.max(longest, end - start);
  }
  return longest;
}

/** Measures the sides of a light: how hard they are where the label stands, and how long they run straight up. */
export function lightShape(rows: AlphaRows, labelRow: number): LightShape {
  const label = rows[labelRow] ?? [];
  const atLabel = Math.max(0, ...label);
  const level = atLabel / 2;
  const side = (from: AlphaRows): number => longestStandstill(from.map((row) => crossing(row, level)));
  return {
    step: Math.max(0, ...label.slice(1).map((alpha, index) => Math.abs(alpha - (label[index] ?? 0)))),
    straight: atLabel < NOTHING ? 0 : Math.max(side(rows), side(rows.map((row) => row.toReversed()))),
    atLabel,
    peak: Math.max(0, ...rows.flat()),
  };
}

/** What is wrong with the sides of a light in a bar of `height` px. */
export function lightFaults({ step, straight, peak }: LightShape, height: number): string[] {
  return [
    ...(peak < 0.1 ? [`no light is painted (at most ${peak.toFixed(2)})`] : []),
    ...(step > STEP_LIMIT
      ? [`beside the label the light changes by ${step.toFixed(3)} from one pixel to the next (at most ${STEP_LIMIT})`]
      : []),
    ...(straight > Math.round(height * STRAIGHT_LIMIT)
      ? [
          `a side of the light is straight for ${straight} of ${height} px (at most ${Math.round(height * STRAIGHT_LIMIT)})`,
        ]
      : []),
  ];
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Leaves the mark alone on the page. The role of the light becomes opaque, so a light theme and a dark one, where the
 * light is 12% of the text colour, are measured in the same 255 steps and against the same limits.
 */
const ALONE = `
  html { --site-lit: #fff !important; }
  body * { visibility: hidden !important; }
  header.oc-bar .oc-nav__marker { visibility: visible !important; }`;

/** Stops the mark and its parts half way between the two tabs, on the first frame on which it travels. */
const STOP_HALF_WAY = `(() => {
  globalThis.__ocHalfWay = new Promise((done) => {
    const mark = document.querySelector('header.oc-bar .oc-nav__marker');
    const centre = () => { const box = mark.getBoundingClientRect(); return box.left + box.width / 2; };
    const start = centre();
    const look = () => {
      const moves = mark.getAnimations({ subtree: true });
      if (moves.length === 0) return void requestAnimationFrame(look);
      const length = moves[0].effect.getComputedTiming().duration;
      const go = (time) => { for (const move of moves) { move.pause(); move.currentTime = time; } };
      go(length - 0.01);
      const middle = (start + centre()) / 2;
      let best = 0;
      let nearest = Infinity;
      for (let time = 0; time < length; time++) {
        go(time);
        const off = Math.abs(centre() - middle);
        if (off < nearest) [nearest, best] = [off, time];
      }
      go(best);
      done(moves.length);
    };
    look();
  });
})()`;

const boxOf = (page: Page, selector: string): Promise<Box> =>
  page.evaluate<Box>(
    `(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
  );

/** The paint of the mark in the window's `box`, from a picture on black and one on white. */
async function paintIn(page: Page, box: Box): Promise<AlphaRows> {
  const shots: PNG[] = [];
  for (const ground of ['#000', '#fff']) {
    await page.evaluate(`document.documentElement.style.setProperty('background', '${ground}', 'important')`);
    await page.evaluate(`document.body.style.setProperty('background', '${ground}', 'important')`);
    shots.push(PNG.sync.read(await page.screenshot({ clip: box, animations: 'allow' })));
  }
  const [black, white] = shots;
  if (!black || !white) return [];
  return Array.from({ length: black.height }, (_, y) =>
    Array.from({ length: black.width }, (_, x) => {
      const at = (y * black.width + x) * 4 + 1;
      return 1 - ((white.data[at] ?? 0) - (black.data[at] ?? 0)) / 255;
    }),
  );
}

export interface BarLightCase extends LightShape {
  readonly light: string;
  readonly theme: string;
  readonly at: string;
}

export interface BarLightReport {
  readonly ok: boolean;
  readonly fails: readonly string[];
  readonly cases: readonly BarLightCase[];
}

const MARK = 'header.oc-bar .oc-nav__marker';
/** Room on both sides of the tab, more than any light reaches. */
const ROOM = 60;

async function measureLight(context: BrowserContext, light: string, theme: string): Promise<BarLightReport> {
  const fails: string[] = [];
  const cases: BarLightCase[] = [];
  const topBar = { style: 'dock', labels: 'text', light };
  await saveSettings(context, { theme, navTabs: { order: [], hidden: [] }, topBar });

  const measure = async (at: string, page: Page): Promise<void> => {
    const [bar, mark] = [await boxOf(page, 'header.oc-bar'), await boxOf(page, MARK)];
    const left = Math.max(0, Math.floor(mark.x - ROOM));
    const rows = await paintIn(page, {
      x: left,
      y: bar.y,
      width: Math.ceil(mark.width) + 2 * ROOM,
      height: bar.height,
    });
    const shape = lightShape(rows, Math.round(bar.height / 2));
    cases.push({ light, theme, at, ...shape });
    fails.push(...lightFaults(shape, bar.height).map((fault) => `${light} ${theme}, ${at}: ${fault}`));
  };
  const open = async (path: string): Promise<Page> => {
    const { page } = await openLabPage(context, path, theme);
    await page.locator(MARK).waitFor({ state: 'attached', timeout: 5000 });
    return page;
  };

  for (const [at, path] of [
    ['at rest on Gym', '/gyms'],
    ['at rest on Problemset', '/problemset'],
  ] as const) {
    const page = await open(path);
    await page.addStyleTag({ content: ALONE });
    await measure(at, page);
    await page.close();
  }

  const page = await open('/problemset');
  await page.evaluate(STOP_HALF_WAY);
  await page.locator('header.oc-bar .oc-nav > a.oc-nav__item[data-key="/gyms"]').hover();
  await page.mouse.down();
  await page.evaluate('globalThis.__ocHalfWay');
  await page.addStyleTag({ content: ALONE });
  await measure('half way from Problemset to Gym', page);
  await page.close();

  // With icons only a small home mark stands between the first tab and the end of the bar.
  await saveSettings(context, { topBar: { ...topBar, labels: 'icons' } });
  const icons = await open('/');
  await icons.addStyleTag({ content: ALONE });
  const bar = await boxOf(icons, 'header.oc-bar');
  const outside = await paintIn(icons, { x: 0, y: bar.y, width: Math.floor(bar.x), height: bar.height });
  const most = Math.max(...outside.flat());
  if (most > NOTHING)
    fails.push(`${light} ${theme}, icons: the light reaches past the end of the bar (${most.toFixed(2)})`);
  await icons.close();
  return { ok: fails.length === 0, fails, cases };
}

/**
 * The gate for the lights on the current tab: at rest on a short and on a long tab and half way through a move, no
 * light has a hard or a straight vertical side, and none is painted outside the bar.
 */
export async function checkBarLight(
  build: string,
  themes: readonly string[],
  lights: readonly string[] = TAB_LIGHTS.map(({ id }) => id),
): Promise<BarLightReport> {
  await ensureMirror();
  const lab = await launchLab({
    build,
    viewport: { width: 1280, height: 400 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    const reports: BarLightReport[] = [];
    for (const theme of themes) for (const light of lights) reports.push(await measureLight(lab.context, light, theme));
    const fails = reports.flatMap((report) => report.fails);
    return { ok: fails.length === 0 && reports.length > 0, fails, cases: reports.flatMap((report) => report.cases) };
  } finally {
    await lab.close();
  }
}
