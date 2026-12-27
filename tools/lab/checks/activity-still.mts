/**
 * The activity of a profile and everything around it keep their place while a slow computer on a slow line loads the
 * page (D265). The CPU runs 6 times slower and the page arrives in pieces, which shows the frames between two steps of a
 * load, and Chrome itself reports every visible move (`layout-shift`) with the element that moved. The theme is saved,
 * as a person has it: with `oc-theme` in the address Chrome gets the skin only after the first paint, and the whole page
 * moves. Each of the eight looks is saved first, then loaded at 1440 and 360 px, on the profile of another
 * person, the own profile and a new account without the rating graph. Then the
 * data of the calendar waits until the check has looked: the title and an empty drawing must hold the room, at the latest
 * ROOM_HELD_WITHIN_MS after the frame arrived. Last, the page stops right after the year list, before the rest of the
 * activity: the list must have its place, its text and its width already.
 *
 * pnpm lab derive-profiles && pnpm exec tsx tools/lab/checks/activity-still.mts <lab build> [--looks a,b] [--loads 1]
 * [--widths 1440,360] [--themes overclock-dark] [--out <folder>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { gotoLabPage, launchLab, openLabPage } from '../browser';
import { NEW_ACCOUNTS } from '../new-account';
import { recordPaintedActivity } from '../painted-activity';
import { labOrigin, readFixtureIndex } from '../paths';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    looks: { type: 'string' },
    loads: { type: 'string', default: '1' },
    widths: { type: 'string', default: '1440,360' },
    themes: { type: 'string', default: 'overclock-dark' },
    out: { type: 'string' },
  },
});
const ACTIVITY_LOOKS = ['boxes', 'crosses', 'knitted', 'moons', 'bits', 'meadow', 'segments', 'abacus'];
const [build] = positionals;
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const looks = options.looks?.split(',') ?? ACTIVITY_LOOKS;

const CPU_SLOWDOWN = 6;
const SLOW_LINE = { offline: false, latency: 40, downloadThroughput: 250_000, uploadThroughput: 250_000 };
const widths = options.widths.split(',').map(Number);
const FIRST = '/profile/Ne_Zha';
const PATHS = [FIRST, `/profile/${readFixtureIndex().vars.handle ?? ''}`, `/profile/${NEW_ACCOUNTS.empty.handle}`];

/** A string, because tsx wraps named functions in a helper that the page does not have. */
const RECORD = `(() => {
  const moves = (window.ocMoves = []);
  const nameOf = (node) => {
    const part = (node?.nodeType === 1 ? node : node?.parentElement);
    const block = part?.closest('[data-sec], #oc-heat, ._UserActivityFrame_frame, .oc-profile-hero, .oc-bar, #footer') ?? part;
    return block?.dataset?.sec ?? (block?.id || block?.className || block?.localName || 'a removed element');
  };
  const placeOf = ({ left, top, width, height }) => [left, top, width, height].map(Math.round).join(' ');
  // These stand over the activity and keep their height.
  const isAbove = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest('.oc-bar, .oc-profile-hero, .oc-plot-head');
  new PerformanceObserver((list) => {
    for (const { sources } of list.getEntries())
      for (const { node, previousRect: from, currentRect: to } of sources)
        if (!isAbove(node))
          moves.push(nameOf(node) + ' (' + (node?.className || node?.nodeName) + ') from ' + placeOf(from) + ' to ' + placeOf(to));
  }).observe({ type: 'layout-shift', buffered: true });
})()`;

const SLOW_SCRIPT = '/oc-lab-slow.js';
/** From the arrival of the frame. A calm computer needs 6 to 9 ms, and the slowest look on a busy one took 612 ms. */
const ROOM_HELD_WITHIN_MS = 2000;

/** Opens the profile of another person, which stops at `placeOf(html)` until `goOn` is called. */
async function openHeldPage(
  context: BrowserContext,
  width: number,
  placeOf: (html: string) => number,
): Promise<{ page: Page; goOn: () => void }> {
  const page = await context.newPage();
  await page.setViewportSize({ width, height: 2600 });
  await page.addInitScript(RECORD);
  // The page of the mirror has a service worker, which would answer in place of the routes.
  const session = await context.newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.setBypassServiceWorker', { bypass: true });
  let goOn = (): void => undefined;
  const isJudged = new Promise<void>((resolve) => (goOn = resolve));
  await page.route(`**${SLOW_SCRIPT}`, async (route) => {
    await isJudged;
    await route.fulfill({ contentType: 'text/javascript', body: '' });
  });
  await page.route(`**${FIRST}`, async (route) => {
    const answer = await route.fetch();
    const html = await answer.text();
    const place = placeOf(html);
    if (place < html.indexOf('<body')) throw new Error('The place to stop at is not in the page');
    const body = `${html.slice(0, place)}<script src="${SLOW_SCRIPT}"></script>${html.slice(place)}`;
    await route.fulfill({ response: answer, body });
  });
  await page.goto(new URL(FIRST, labOrigin()).href, { waitUntil: 'commit' });
  return { page, goOn };
}

const yearListEnd = (html: string): number => {
  const start = html.indexOf('<select name="yearSelect"');
  return start < 0 ? -1 : html.indexOf('</select>', start) + '</select>'.length;
};

/** The page stops inside the activity, right after the year list. */
async function judgeLateRest(context: BrowserContext, theme: string, width: number): Promise<void> {
  const { page, goOn } = await openHeldPage(context, width, yearListEnd);
  const where = `${theme}, ${String(width)} px, the rest of the activity comes late`;
  const list = page.locator('select[name="yearSelect"]');
  const read = async (): Promise<string> => {
    const box = await list.boundingBox();
    const text = await list.evaluate((select: HTMLSelectElement) => select.options[0]?.text);
    return `${text ?? ''} ${[box?.x, box?.width].map((side) => Math.round(side ?? 0)).join(' ')}`;
  };
  await list.waitFor();
  await page.waitForTimeout(500);
  const early = await read();
  if (out) await page.screenshot({ path: join(out, `late-rest-${String(width)}.png`) });
  goOn();
  await page.waitForLoadState();
  await page.locator('.oc-heat-head-title').waitFor();
  const late = await read();
  if (early !== late) faults.push(`${where}: the year list is "${early}" and then "${late}" (text, left, width)`);
  loads++;
  await page.close();
}

/** The page stops before the data of the activity: the title and an empty drawing stand there, and stay put. */
async function judgeLateData(context: BrowserContext, look: string, theme: string, width: number): Promise<void> {
  const { page, goOn } = await openHeldPage(context, width, (html) =>
    html.lastIndexOf('<script', html.lastIndexOf('calendar_yearview_blocks')),
  );
  const where = `${look}, ${theme}, ${String(width)} px, data that comes late`;
  await page.locator('._UserActivityFrame_frame').waitFor({ state: 'attached' });
  const arrivedAt = Date.now();
  await page
    .waitForFunction(
      () =>
        document.querySelector('._UserActivityFrame_frame')?.ariaBusy === 'true' &&
        document.querySelector('.oc-heat-head-title')?.checkVisibility() &&
        document.querySelector('#oc-heat')?.clientHeight,
      undefined,
      { timeout: ROOM_HELD_WITHIN_MS },
    )
    .catch(() => undefined);
  roomHeldAfterMs.push(Date.now() - arrivedAt);
  const early = await page.evaluate(() => ({
    title: document.querySelector('.oc-heat-head-title')?.checkVisibility() ?? false,
    drawing: document.querySelector('#oc-heat')?.clientHeight ?? 0,
    isWaiting: document.querySelector('._UserActivityFrame_frame')?.ariaBusy === 'true',
  }));
  if (out)
    await page.screenshot({
      path: join(out, `late-${look}-${String(width)}.png`),
      clip: { x: 0, y: 0, width, height: 2000 },
    });
  if (!early.isWaiting || !early.title || !early.drawing)
    faults.push(`${where}: ${JSON.stringify(early)} while it waits`);
  goOn();
  await page.waitForLoadState();
  await page.waitForTimeout(1500);
  const moves = await page.evaluate<string[]>('window.ocMoves');
  faults.push(...new Set(moves.map((move) => `${where}: ${move}`)));
  loads++;
  await page.close();
}

const faults: string[] = [];
const roomHeldAfterMs: number[] = [];
let loads = 0;
// Tall enough for the whole activity: Chrome reports no move outside the window.
const { context, close } = await launchLab({
  build,
  viewport: { width: 1440, height: 2600 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
try {
  for (const theme of options.themes.split(','))
    for (const look of looks) {
      const { page } = await openLabPage(context, FIRST, theme);
      await page.evaluate(
        `new Promise((done) => {
          addEventListener('message', ({ data }) => data?.type === 'oc-dev-settings-ok' && setTimeout(done, 300));
          postMessage({ type: 'oc-dev-settings', patch: { theme: '${theme}', activityLook: '${look}' } }, '*');
        })`,
      );
      // Leaves the copies for the first paint of the next page.
      await gotoLabPage(page, new URL(FIRST, labOrigin()));
      await page.waitForTimeout(1500);
      await page.close();
      for (const width of widths)
        for (const path of PATHS)
          for (let load = 0; load < Number(options.loads); load++) {
            const slow = await context.newPage();
            await slow.setViewportSize({ width, height: 2600 });
            await slow.addInitScript(RECORD);
            await slow.addInitScript(recordPaintedActivity({ whileBusy: false }));
            const session = await context.newCDPSession(slow);
            await session.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
            await session.send('Network.enable');
            await session.send('Network.emulateNetworkConditions', SLOW_LINE);
            await slow.goto(new URL(path, labOrigin()).href, { waitUntil: 'domcontentloaded' });
            await slow.locator('#oc-heat').waitFor();
            await slow.waitForTimeout(2500);
            const { moves, heights } = await slow.evaluate<{ moves: string[]; heights: string[] }>(
              '({ moves: window.ocMoves, heights: window.ocPainted })',
            );
            loads++;
            const where = `${look}, ${theme}, ${path}, ${String(width)} px`;
            faults.push(...new Set(moves.map((move) => `${where}: ${move}`)));
            if (heights.length !== 1) faults.push(`${where}: the activity is ${heights.join(', then ')}`);
            await slow.close();
          }
      for (const width of widths) await judgeLateData(context, look, theme, width);
      if (look === looks[0]) for (const width of widths) await judgeLateRest(context, theme, width);
    }
} finally {
  await close();
}
console.log(JSON.stringify({ ok: faults.length === 0, loads, roomHeldAfterMs, faults: [...new Set(faults)] }, null, 2));
if (faults.length) process.exitCode = 1;
