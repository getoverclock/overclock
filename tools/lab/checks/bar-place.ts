import type { BrowserContext, Page } from 'playwright';
import { PNG } from 'pngjs';

import { ensureMirror, launchLab, type LaunchOptions, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

/** A page that fits in the window, so it has no scrollbar, one that does not, and one with a frame narrower than the bar. */
export const BAR_CHECK_PAGES = ['not-found', 'problemset', 'top'] as const;

/** Half a device pixel: less than this is rounding, not a move. */
const SAME_PLACE_PX = 0.5;

export interface BarPlace {
  readonly page: string;
  /** The page is higher than the window, so it scrolls. */
  readonly scrolls: boolean;
  /** The left edge of the top bar: alone, under the open command palette, and above My practice. */
  readonly left: number;
  readonly leftWithPalette: number;
  readonly leftWithView: number;
}

/** Lists each move of the top bar that a reader would see: from page to page, and when a layer opens. */
export function barPlaceFaults(places: readonly BarPlace[]): string[] {
  const faults: string[] = [];
  if (!places.some(({ scrolls }) => scrolls) || places.every(({ scrolls }) => scrolls)) {
    faults.push('the check needs a page that scrolls and one that does not');
  }
  const [first] = places;
  for (const { page, left, leftWithPalette, leftWithView } of places) {
    if (first && Math.abs(left - first.left) > SAME_PLACE_PX) {
      faults.push(`the bar starts at ${String(first.left)} px on ${first.page} and at ${String(left)} px on ${page}`);
    }
    const withLayer = { 'the command palette': leftWithPalette, 'My practice': leftWithView };
    for (const [layer, moved] of Object.entries(withLayer)) {
      if (Math.abs(moved - left) <= SAME_PLACE_PX) continue;
      faults.push(`${layer} moves the bar on ${page} from ${String(left)} px to ${String(moved)} px`);
    }
  }
  return faults;
}

const barLeft = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const bar = document.querySelector('header.oc-bar');
    if (!bar) throw new Error('the page has no top bar');
    return bar.getBoundingClientRect().left;
  });

/** The color of the page and of the room of its scrollbar beside it, under a layer that dims the page. */
export interface StripLook {
  readonly layer: string;
  readonly page: readonly number[];
  readonly strip: readonly number[];
}

/** The two colors are blended in different ways, so a channel can differ by a rounding step or two. */
const SAME_COLOR = 3;

/** Lists each layer that dims the page and leaves the room of the scrollbar bright. */
export function stripFaults(looks: readonly StripLook[]): string[] {
  return looks
    .filter(({ page, strip }) => page.some((value, i) => Math.abs(value - (strip[i] ?? 0)) > SAME_COLOR))
    .map(({ layer, page, strip }) => `beside ${layer} the page is ${page.join(' ')} and the strip ${strip.join(' ')}`);
}

/** Near the lower right corner of a short page, where nothing but the page shows. */
async function stripLook(page: Page, layer: string): Promise<StripLook> {
  await page.waitForTimeout(700);
  const { data, width, height } = PNG.sync.read(await page.screenshot({ scale: 'css' }));
  const at = (fromRight: number): number[] => {
    const start = ((height - 40) * width + width - fromRight) * 4;
    return [...data.subarray(start, start + 3)];
  };
  return { layer, page: at(20), strip: at(7) };
}

/** Codeforces' popup, in a window higher than the page: the missing page of the lab has no Codeforces script to open one. */
async function besidePopup(page: Page): Promise<StripLook> {
  const before = page.viewportSize();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: before?.width ?? 1440, height: height + 200 });
  await page.evaluate("void jQuery.facebox('<p>Popup</p>')");
  await page.locator('#facebox .content').waitFor({ timeout: 15_000 });
  const look = await stripLook(page, 'a Codeforces popup');
  await page.evaluate("void jQuery(document).trigger('close.facebox')");
  await page.locator('#facebox_overlay').waitFor({ state: 'detached', timeout: 15_000 });
  if (before) await page.setViewportSize(before);
  return look;
}

/** One look at the filters of My practice: where they show, or null while they do not. */
export interface FilterLook {
  readonly at: number;
  readonly place: string | null;
}

/** Lists each time the filters went away or moved after they first showed. */
export function filterFaults(looks: readonly FilterLook[]): string[] {
  const seen = looks.slice(looks.findIndex(({ place }) => place !== null));
  if (!seen[0]?.place) return ['the filters of My practice never showed'];
  return seen.flatMap(({ at, place }, i) => {
    const before = seen[i - 1];
    if (!before || before.place === place) return [];
    const now =
      place === null ? 'went away' : before.place === null ? 'came back' : `moved from ${before.place} to ${place}`;
    return [`the filters of My practice ${now} at ${String(Math.round(at))} ms`];
  });
}

/** Records each change, once per frame. A string, because tsx wraps functions in a helper the page does not have. */
const WATCH_FILTERS = `(() => {
  if (window !== top) return;
  const looks = (window.ocFilterLooks = []);
  const look = () => {
    const row = [...document.querySelectorAll('.oc-practice .oc-segmented')]
      .find((node) => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    const box = row?.getBoundingClientRect();
    const place = box ? Math.round(box.left) + ',' + Math.round(box.top) : null;
    if (document.querySelector('main.oc-practice .oc-practice__loading')) window.ocSawLoading = true;
    if (!looks.length || looks.at(-1).place !== place) looks.push({ at: performance.now(), place });
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
})();`;

const SLOW_ANSWER_MS = 600;

/** The first ever visit to My practice, with answers as slow as those of the real site. */
async function firstVisitFaults(context: BrowserContext, theme: string): Promise<string[]> {
  const slow = /\/api\//;
  await context.route(slow, async (route) => {
    await new Promise((done) => setTimeout(done, SLOW_ANSWER_MS));
    await route.continue();
  });
  const { page } = await openLabPage(context, '/problemset#oc-practice', theme, async (blank) => {
    await blank.addInitScript(WATCH_FILTERS);
  });
  await page.locator('main.oc-practice .oc-practice__list .oc-practice__row').first().waitFor({ timeout: 30_000 });
  await page.locator('main.oc-practice .oc-practice__loading').waitFor({ state: 'detached', timeout: 30_000 });
  await page.waitForTimeout(500);
  const { looks, sawLoading } = (await page.evaluate(
    '({ looks: window.ocFilterLooks, sawLoading: window.ocSawLoading === true })',
  )) as { looks: FilterLook[]; sawLoading: boolean };
  await page.close();
  await context.unroute(slow);
  if (!sawLoading) throw new Error('My practice had stored data, so this was no first visit');
  return filterFaults(looks);
}

/**
 * Fails when the top bar does not start at one place on every page, or moves when the palette or My practice opens
 * (D174), when the filters of My practice go away or move while a first visit loads, or when the room of the scrollbar stays
 * bright beside a dimmed page.
 */
export async function barPlaceCheck(options: {
  readonly launch: LaunchOptions;
  readonly theme: string;
  readonly pages?: readonly string[];
}): Promise<Record<string, unknown>> {
  await ensureMirror();
  const { vars } = readFixtureIndex();
  const places: BarPlace[] = [];
  const strips: StripLook[] = [];
  let ofFirstVisit: string[];
  const lab = await launchLab({ ...options.launch, pageScrollbars: true });
  try {
    // First, while the profile is empty.
    ofFirstVisit = await firstVisitFaults(lab.context, options.theme);
    for (const target of selectLabPages(options.pages ?? BAR_CHECK_PAGES)) {
      const { page } = await openLabPage(lab.context, resolvePagePath(target, vars), options.theme);
      const scrolls = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight);
      const left = await barLeft(page);
      await page.keyboard.press('ControlOrMeta+k');
      const palette = page.locator('dialog.oc-palette[open]');
      await palette.waitFor({ timeout: 15_000 });
      const leftWithPalette = await barLeft(page);
      if (!scrolls) strips.push(await stripLook(page, 'the command palette'));
      await page.keyboard.press('Escape');
      await palette.waitFor({ state: 'detached', timeout: 15_000 });
      if (scrolls) strips.push(await besidePopup(page));
      await page.evaluate(() => {
        location.hash = '#oc-practice';
      });
      await page.locator('main.oc-practice').waitFor({ timeout: 15_000 });
      await page.waitForTimeout(500);
      places.push({ page: target.id, scrolls, left, leftWithPalette, leftWithView: await barLeft(page) });
      await page.close();
    }
  } finally {
    await lab.close();
  }
  const faults = [...ofFirstVisit, ...barPlaceFaults(places), ...stripFaults(strips)];
  return { ok: faults.length === 0, theme: options.theme, faults, places, strips };
}
