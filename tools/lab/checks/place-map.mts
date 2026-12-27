/**
 * Checks the map of the Ratings page (D222) on lists of invented people: the band of a tall and of a wide country, a
 * country without one, and the card with one city on the page of a city and of organizations, in Dark and Light. The
 * labels are measured as the browser drew them: none lies on a dot, on another label or outside its map. The band has
 * its height in the first frame, no empty third and no border, and keeps its height when a city opens. The shape file
 * is read only where a map shows. Exits with an error when a rule breaks.
 *
 * It needs `pnpm lab derive-friends` and `pnpm lab derive-ratings` once.
 *
 * pnpm exec tsx tools/lab/checks/place-map.mts <lab build> [--widths <px,px>] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { launchLab, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

type Form = 'band' | 'box' | 'none';
const PAGES: Readonly<Record<string, Form>> = {
  'ratings-country': 'band',
  'ratings-wide-country': 'band',
  'ratings-small-country': 'none',
  'ratings-city': 'box',
  'ratings-own-organization': 'box',
  'ratings-organization': 'box',
  ratings: 'none',
  'ratings-friends': 'none',
};
const THEMES = ['overclock-dark', 'overclock-light'];
const MOST_NODES = 300;
const BAND_HEIGHT = 312;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { widths: { type: 'string' }, out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const widths = (options.widths ?? '1440,1319,1024,360').split(',').map(Number);
const { vars } = readFixtureIndex();
const faults: string[] = [];
let judged = 0;
let lowestContrast = 21;

/**
 * Notes the height of the map in each frame that has the styles of the theme: a fresh profile gets them late, because
 * the check names the theme in the address. `pnpm lab still` looks for moves of the page on a normal load.
 */
const NOTE_FRAMES = `(() => {
  globalThis.__name = (named) => named;
  globalThis.__mapHeights = [];
  const note = () => {
    const map = document.querySelector('[data-oc-place-map]');
    if (map && getComputedStyle(map).getPropertyValue('--oc-aside-width-home'))
      globalThis.__mapHeights.push(Math.round(map.getBoundingClientRect().height));
    requestAnimationFrame(note);
  };
  requestAnimationFrame(note);
})()`;

const look = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('[data-oc-place-map]');
    const pane = host?.querySelector('.oc-place-map__pane');
    const drawing = pane?.querySelector('svg');
    const frame = pane?.getBoundingClientRect();
    if (!host || !pane || !drawing || !frame) return null;
    const dots = [...drawing.querySelectorAll<SVGPathElement>('.oc-map-dot')].flatMap((path) => {
      const radius = Number(path.getAttribute('stroke-width')) / 2;
      return [...(path.getAttribute('d') ?? '').matchAll(/M([\d.-]+) ([\d.-]+)/gu)].map(([, x, y]) => ({
        x: Number(x),
        y: Number(y),
        radius,
      }));
    });
    const mark = drawing.querySelector('.oc-map-mark');
    if (mark)
      dots.push({
        x: Number(mark.getAttribute('cx')),
        y: Number(mark.getAttribute('cy')),
        radius: Number(mark.getAttribute('r')),
      });
    const paper = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const lightOf = (color: string, opacity: number, under: string): number => {
      if (!paper) return 0;
      for (const [part, over] of [
        [1, under],
        [opacity, color],
      ] as const) {
        paper.globalAlpha = part;
        paper.fillStyle = over;
        paper.fillRect(0, 0, 1, 1);
      }
      const [red = 0, green = 0, blue = 0] = [...paper.getImageData(0, 0, 1, 1).data].map((value) =>
        value <= 10 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    /** The halo of a label has the colour of the ground it stands on. */
    const contrastOf = (text: SVGTextElement): number => {
      const { fill, stroke } = getComputedStyle(text);
      const opacity = Number(getComputedStyle(text.parentElement ?? text).opacity);
      const [bright = 0, dark = 0] = [lightOf(fill, opacity, stroke), lightOf(stroke, 1, stroke)].sort((a, b) => b - a);
      return (bright + 0.05) / (dark + 0.05);
    };
    const labels = [...drawing.querySelectorAll('text')].map((text) => {
      const box = text.getBoundingClientRect();
      // The box of a line has room over and under the letters, which touch nothing.
      return {
        text: text.textContent,
        left: box.left - frame.left,
        right: box.right - frame.left,
        top: box.top - frame.top + 1,
        bottom: box.bottom - frame.top - 1,
        contrast: contrastOf(text),
      };
    });
    const list = host.querySelector<HTMLElement>('.oc-place-map__list');
    return {
      form: host.dataset.ocPlaceMap,
      height: host.firstElementChild?.getBoundingClientRect().height ?? 0,
      width: frame.width,
      paneHeight: frame.height,
      nodes: drawing.querySelectorAll('*').length,
      land: drawing.querySelectorAll('.oc-map-land').length,
      landStroke: getComputedStyle(drawing.querySelector('.oc-map-land') ?? drawing).stroke,
      words: drawing.getAttribute('aria-label') ?? '',
      dots,
      labels,
      isStacked: list ? list.getBoundingClientRect().top >= frame.bottom - 1 : false,
      rows: list?.querySelectorAll('[data-oc-city]').length ?? 0,
      largest: [...(list?.querySelectorAll<HTMLElement>('[data-oc-city]') ?? [])]
        .slice(0, 2)
        .map((row) => row.dataset.ocCity ?? ''),
      lists: document.querySelectorAll("[data-oc-place-box='cities']").length,
      isBesidePeople: host.closest('#sidebar') !== null && !document.querySelector('#pageContent [data-oc-place-map]'),
      caption: host.querySelector('.oc-place-map__words')?.textContent ?? '',
    };
  });

function judgeLabels(seen: NonNullable<Awaited<ReturnType<typeof look>>>, fault: (text: string) => void): void {
  const { labels, dots, width, paneHeight } = seen;
  for (const [at, label] of labels.entries()) {
    if (label.left < 2 || label.right > width - 2 || label.top < 2 || label.bottom > paneHeight - 2)
      fault(`the label ${label.text} leaves its map`);
    const hit = dots.find(({ x, y, radius }) => {
      const across = Math.max(label.left - x, 0, x - label.right);
      const down = Math.max(label.top - y, 0, y - label.bottom);
      return Math.hypot(across, down) < radius;
    });
    if (hit) fault(`the label ${label.text} lies on a dot`);
    lowestContrast = Math.min(lowestContrast, label.contrast);
    if (label.contrast < 4.5) fault(`the label ${label.text} has a contrast of ${label.contrast.toFixed(1)}`);
    const other = labels
      .slice(at + 1)
      .find(
        (next) =>
          label.left < next.right && label.right > next.left && label.top < next.bottom && label.bottom > next.top,
      );
    if (other) fault(`the labels ${label.text} and ${other.text} touch`);
  }
}

async function judge(context: BrowserContext, id: string, theme: string, width: number, visit: number): Promise<void> {
  const form = PAGES[id] ?? 'none';
  const [spec] = selectLabPages([id]);
  if (!spec) return;
  const files: string[] = [];
  const { page, pageErrors } = await openLabPage(context, resolvePagePath(spec, vars), theme, async (tab) => {
    await tab.addInitScript({ content: NOTE_FRAMES });
    tab.on('request', (request) => {
      if (request.url().includes('/maps/')) files.push(request.url());
    });
  });
  await page.waitForTimeout(600);
  const fault = (text: string): void => {
    faults.push(`${id}, ${theme}, ${String(width)} px, visit ${String(visit)}: ${text}`);
  };
  judged++;
  for (const error of pageErrors) fault(`an error on the page: ${error}`);
  const notes = await page.evaluate(() => ({
    heights: (globalThis as unknown as { __mapHeights: number[] }).__mapHeights,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  if (notes.sideways > 0) fault(`the page is ${String(notes.sideways)} px wider than the window`);
  const seen = await look(page);
  if (form === 'none') {
    if (seen) fault('a map shows');
    if (files.length > 0) fault(`it reads ${files.join(', ')}`);
  } else if (seen?.form !== form) fault(`no ${form} with a map`);
  else {
    if (new Set(notes.heights).size !== 1)
      fault(`the map has the heights ${[...new Set(notes.heights)].join(', ')} px`);
    if (seen.nodes > MOST_NODES) fault(`the drawing has ${String(seen.nodes)} nodes`);
    if (seen.land !== 1 || seen.landStroke !== 'none') fault('the land is more than one soft fill');
    judgeLabels(seen, fault);
    if (form === 'box') {
      if (seen.labels.length !== 1) fault(`the card has ${String(seen.labels.length)} labels`);
      if (!/^.+(In the [a-z-]+ of )?India$/u.test(seen.caption)) fault(`the card says "${seen.caption}"`);
    } else {
      if (seen.labels.length > 8 || seen.labels.length < 2) fault(`the band has ${String(seen.labels.length)} labels`);
      if (!seen.isStacked && Math.abs(seen.height - BAND_HEIGHT) > 1)
        fault(`the band is ${String(seen.height)} px high`);
      for (const name of seen.largest)
        if (!seen.labels.some(({ text }) => text === name)) fault(`the large city ${name} has no name on the map`);
      if (seen.rows !== 8) fault(`the list has ${String(seen.rows)} cities`);
      if (seen.lists !== 1) fault(`the page has ${String(seen.lists)} lists of cities`);
      if (!seen.isBesidePeople) fault('the map stands between the head and the people');
      const columns = [0, 0, 0];
      const lines = [0, 0, 0];
      for (const { x, y } of seen.dots) {
        columns[Math.min(2, Math.floor((3 * x) / seen.width))]!++;
        lines[Math.min(2, Math.floor((3 * y) / seen.paneHeight))]!++;
      }
      if (columns.includes(0) || lines.includes(0)) fault('a third of the map has no city');
    }
  }
  if (out) {
    const name = `${id}-${theme.replace('overclock-', '')}-${String(width)}${visit === 1 ? '-first' : ''}.png`;
    await page.screenshot({ path: join(out, name) });
  }
  if (form === 'band' && seen && visit === 2) await judgePointer(page, id, theme, width, fault);
  await page.close();
}

async function judgePointer(
  page: Page,
  id: string,
  theme: string,
  width: number,
  fault: (text: string) => void,
): Promise<void> {
  const pane = page.locator('.oc-place-map__pane');
  await pane.scrollIntoViewIfNeeded();
  const seen = await look(page);
  const largest = seen?.dots.toSorted((a, b) => b.radius - a.radius)[1];
  if (!seen || !largest) return;
  const listTop = (): Promise<number> =>
    page.evaluate(
      () => (document.querySelector('.ratingsDatatable')?.getBoundingClientRect().top ?? 0) + window.scrollY,
    );
  const before = await listTop();
  await pane.hover({ position: { x: largest.x, y: largest.y } });
  const tip = await page.locator('.oc-place-map__tip').textContent();
  if (!/\d+ in \d+ organizations?/u.test(tip ?? '')) fault(`the pointer shows "${String(tip)}"`);
  if ((await page.locator('.oc-place-row[data-oc-pointed]').count()) !== 1) fault('the pointer marks no row');
  if (out)
    await page.screenshot({ path: join(out, `${id}-${theme.replace('overclock-', '')}-${String(width)}-hover.png`) });
  await pane.click({ position: { x: largest.x, y: largest.y } });
  await page.mouse.move(2, 2);
  const open = page.locator('.oc-place-map__list [data-oc-city][aria-expanded=true]');
  if ((await open.count()) !== 1) fault(`a click opens ${String(await open.count())} cities`);
  if ((await page.locator('.oc-map-dot--dim').count()) === 0) fault('the other dots are not dimmer after a click');
  if (Math.abs((await listTop()) - before) > 0.5) fault('the list of people moves when a city opens');
  if (out)
    await page.screenshot({ path: join(out, `${id}-${theme.replace('overclock-', '')}-${String(width)}-open.png`) });
  await open.first().click();
  await judgeWholeList(page, fault);
  if (out)
    await page.screenshot({ path: join(out, `${id}-${theme.replace('overclock-', '')}-${String(width)}-all.png`) });
  await judgeFewer(page, fault);
}

/** The rows of the list, with what is in view of each. */
const listRows = (page: Page) =>
  page.evaluate(() => {
    const body = document.querySelector('.oc-place-map__list .oc-place-box__body');
    const more = body?.querySelector('.oc-place-box__more');
    if (!body || !more) return null;
    const top = body.getBoundingClientRect().top;
    const end = more.getBoundingClientRect().top;
    const rows = [...body.querySelectorAll('[data-oc-city]')].map((row) => {
      const place = document.createRange();
      place.selectNodeContents(row.querySelector('.oc-place-row__place') ?? row);
      const name = row.querySelector('.oc-place-row__name')?.getBoundingClientRect().left ?? 0;
      const box = row.getBoundingClientRect();
      return {
        name,
        bar: row.querySelector('.oc-place-row__share')?.getBoundingClientRect().left ?? 0,
        gap: name - place.getBoundingClientRect().right,
        isWhole: box.top >= top - 1 && box.bottom <= end + 1,
        isCut: box.top < end - 4 && box.bottom > end + 4,
      };
    });
    return { rows, moreTop: end, scrolled: body.scrollTop, pageScrolled: window.scrollY };
  });

/** "Show all" with a real click, then the wheel over a row: it moves the list, and the page when the list ends. */
async function judgeWholeList(page: Page, fault: (text: string) => void): Promise<void> {
  const closed = await listRows(page);
  await page.locator('.oc-place-map__list .oc-place-box__more').click();
  const whole = await listRows(page);
  if (!closed || !whole) {
    fault('the band has no whole list');
    return;
  }
  const inView = whole.rows.filter(({ isWhole }) => isWhole).length;
  if (inView < Math.min(16, whole.rows.length)) fault(`"Show all" shows ${String(inView)} rows`);
  if (whole.rows.length > 16 && !whole.rows.some(({ isCut }) => isCut)) fault('no cut row says that there is more');
  for (const [at, { name, bar }] of closed.rows.entries()) {
    const next = whole.rows[at];
    if (!next || Math.abs(next.name - name) > 0.5 || Math.abs(next.bar - bar) > 0.5)
      fault(`the name or the bar of row ${String(at + 1)} moves`);
  }
  for (const at of [0, 9, 99, whole.rows.length - 1]) {
    const row = whole.rows[at];
    if (row && row.gap < 8) fault(`${row.gap.toFixed(1)} px between the number ${String(at + 1)} and its name`);
  }
  if (whole.pageScrolled !== closed.pageScrolled) fault('the page jumps with "Show all"');
  const third = page.locator('.oc-place-map__list [data-oc-city]').nth(2);
  await third.locator('.oc-place-row__name').hover();
  await page.mouse.wheel(0, 90);
  await page.waitForTimeout(200);
  const wheeled = await listRows(page);
  if (!wheeled?.scrolled) fault('the wheel does not move the list');
  if (wheeled && wheeled.pageScrolled !== whole.pageScrolled) fault('the wheel moves the page before the list ends');
  await page.mouse.wheel(0, 9000);
  await page.waitForTimeout(300);
  const end = await listRows(page);
  if (!end?.rows.at(-1)?.isWhole) fault('the last city cannot be reached');
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(300);
  const after = await listRows(page);
  if (after && end && after.pageScrolled <= whole.pageScrolled)
    fault('the page does not scroll on at the end of the list');
}

async function judgeFewer(page: Page, fault: (text: string) => void): Promise<void> {
  const button = page.locator('.oc-place-map__list .oc-place-box__more');
  // A click scrolls to a button out of view, and that is no move of the page.
  await button.scrollIntoViewIfNeeded();
  const before = await listRows(page);
  await button.click();
  const fewer = await listRows(page);
  if (fewer?.rows.length !== 8) fault(`"Show fewer" leaves ${String(fewer?.rows.length)} cities`);
  if (before && fewer && fewer.pageScrolled > 0 && Math.abs(fewer.moreTop - before.moreTop) > 1)
    fault(`"Show fewer" moves its button by ${String(Math.round(fewer.moreTop - before.moreTop))} px`);
}

for (const width of widths) {
  const lab = await launchLab({
    build,
    viewport: { width, height: 1000 },
    scale: out ? 2 : 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    // The places of the user come from a first visit, as for a person who used the page before.
    const first = await openLabPage(lab.context, '/ratings', 'overclock-dark');
    await first.page
      .waitForFunction(() => localStorage.getItem('oc-own-places') !== null, null, { timeout: 5000 })
      .catch(() => undefined);
    await first.page.close();
    for (const [at, theme] of THEMES.entries())
      for (const id of Object.keys(PAGES)) {
        if (at === 0) await judge(lab.context, id, theme, width, 1);
        await judge(lab.context, id, theme, width, 2);
      }
  } finally {
    await lab.close();
  }
}

console.log(JSON.stringify({ ok: faults.length === 0 && judged > 0, judged, lowestContrast, faults }, null, 2));
process.exit(faults.length === 0 && judged > 0 ? 0 : 1);
