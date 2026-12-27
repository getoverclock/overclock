/**
 * Checks the photos in the head of the country and city pages of Ratings (D225), in Dark and Light on six widths. The
 * pages of other places are the lab page of India with another name in its selects. For each page: the photo of the
 * place over the whole head, at the right with at least 8 px to every text, or none; one picture file loaded or none, the list at one height in every frame,
 * and a mark after the name of a city without a photo. Then the credit opens from the photo, and the switch of
 * Customize takes the photo away and brings it back. Exits with an error when a rule breaks.
 *
 * With `--store` the build is one of `pnpm lab build <name> --store-pictures`, where some places have no photo.
 *
 * It needs `pnpm lab derive-friends` and `pnpm lab derive-ratings` once.
 *
 * pnpm exec tsx tools/lab/checks/place-pictures.mts <lab build> [--store] [--widths <px,px>] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page, Request } from 'playwright';

import { saveSettings } from '../bar-style';
import { launchLab, openLabPage } from '../browser';
import { labOrigin } from '../paths';

interface Place {
  readonly id: string;
  readonly path: string;
  /** The file of the photo; null for a place without one. */
  readonly file: string | null;
  /** The photo is only in the full build. */
  readonly fullOnly?: boolean;
  readonly isCity?: boolean;
  /** The photo stands at the right of the text, not over the whole head. */
  readonly isSide?: boolean;
}

const INDIA = '/ratings/country/India';
const GUWAHATI = `${INDIA}/city/Guwahati`;
const PLACES: readonly Place[] = [
  { id: 'india', path: INDIA, file: 'in' },
  { id: 'china', path: '/ratings/country/China', file: 'cn' },
  { id: 'egypt', path: '/ratings/country/Egypt', file: 'eg' },
  { id: 'long-name', path: '/ratings/country/Bosnia and Herzegovina', file: 'ba', fullOnly: true },
  { id: 'side', path: '/ratings/country/Netherlands', file: 'nl', isSide: true },
  { id: 'kuwait', path: '/ratings/country/Kuwait', file: null },
  { id: 'italy', path: '/ratings/country/Italy', file: 'it', fullOnly: true },
  { id: 'guwahati', path: GUWAHATI, file: 'in-guwahati', isCity: true },
  {
    id: 'other-spelling',
    path: '/ratings/country/Russia/city/Saint Petersburg',
    file: 'ru-st-petersburg',
    isCity: true,
  },
  { id: 'milan', path: '/ratings/country/Italy/city/Milan', file: 'it-milan', fullOnly: true, isCity: true },
  { id: 'rajkot', path: `${INDIA}/city/Rajkot`, file: null, isCity: true },
  { id: 'world', path: '/ratings', file: null },
  { id: 'friends', path: '/ratings/friends/true', file: null },
];
const THEMES = ['overclock-dark', 'overclock-light'];
/** A photo over the whole head, and one at the right of the text. */
const WIDE_HEIGHT = 168;
const SIDE = { width: 336, height: 120, narrowest: 160 };
/** The head of a place without a photo is this high at most. */
const LOW_HEAD = 60;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    store: { type: 'boolean', default: false },
    widths: { type: 'string' },
    out: { type: 'string' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const widths = (options.widths ?? '1672,1440,1280,1024,640,360').split(',').map(Number);
const faults: string[] = [];
const seenWidths = new Set<string>();
let judged = 0;

const fileOf = ({ file, fullOnly }: Place): string | null => (options.store && fullOnly ? null : file);

/** Serves the lab page of India under the address of another place, with that place in its selects. */
async function serveOtherPlaces(context: BrowserContext): Promise<void> {
  const isOtherPlace = ({ pathname }: URL): boolean =>
    pathname.startsWith('/ratings/country/') && pathname !== INDIA && pathname !== GUWAHATI;
  await context.route(isOtherPlace, async (route) => {
    const { pathname } = new URL(route.request().url());
    const [, , , country = '', , city] = decodeURIComponent(pathname).split('/');
    const page = await (await fetch(`${labOrigin()}${city ? GUWAHATI : INDIA}`)).text();
    const body = page
      .replaceAll('<option value="India" selected="selected">India,', `<option value="${country}" selected>${country},`)
      .replaceAll(
        '<option value="Guwahati" selected="selected">Guwahati,',
        `<option value="${city ?? ''}" selected>${city ?? ''},`,
      );
    await route.fulfill({ body, contentType: 'text/html; charset=utf-8' });
  });
}

/**
 * Notes in each frame that has the styles of the theme how high the head is and how far under its top the list stands.
 * Not the place on the page: the row of tabs above wraps once, when the first page of a profile learns its own places.
 */
const NOTE_FRAMES = `(() => {
  globalThis.__name = (named) => named;
  globalThis.__headFrames = [];
  const note = () => {
    const head = document.querySelector('.oc-place-head');
    const list = document.querySelector('.ratingsDatatable');
    if (head && list && getComputedStyle(head).display === 'flex') {
      globalThis.__headFrames.push({
        top: Math.round(list.getBoundingClientRect().top - head.getBoundingClientRect().top),
        height: Math.round(head.getBoundingClientRect().height),
        photo: Math.round(head.querySelector('.oc-place-picture')?.getBoundingClientRect().width ?? 0),
        wash: Math.round(head.querySelector('.oc-place-head__main')?.getBoundingClientRect().width ?? 0),
      });
    }
    requestAnimationFrame(note);
  };
  requestAnimationFrame(note);
})()`;

const look = (page: Page) =>
  page.evaluate(() => {
    const head = document.querySelector('.oc-place-head');
    const button = document.querySelector<HTMLElement>('.oc-place-picture');
    const image = button?.querySelector('.oc-place-picture__photo');
    const box = button?.checkVisibility() ? button.getBoundingClientRect() : null;
    const headBox = head?.getBoundingClientRect();
    const words: { text: string; gap: number }[] = [];
    const walker = document.createTreeWalker(document.querySelector('#pageContent') ?? document.body, 4);
    while (box && walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim();
      if (!text || !walker.currentNode.parentElement?.checkVisibility({ visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const line of range.getClientRects()) {
        if (line.width === 0 || line.bottom <= box.top || line.top >= box.bottom) continue;
        words.push({ text: text.slice(0, 40), gap: line.left < box.left ? box.left - line.right : -1 });
      }
    }
    return {
      head: headBox && { width: headBox.width, height: headBox.height, right: headBox.right },
      textEnd: Math.max(
        0,
        ...[...document.querySelectorAll('.oc-place-head__fact')].map((fact) => fact.getBoundingClientRect().right),
      ),
      photo: box && {
        file: /\/places\/(.+)\.avif"/u.exec(image ? getComputedStyle(image).backgroundImage : '')?.[1] ?? '',
        title: button?.title ?? '',
        width: box.width,
        height: box.height,
        right: box.right,
      },
      near: words.filter(({ gap }) => gap < 8),
      hasMark: document.querySelector('.oc-place-head__pin')?.checkVisibility() ?? false,
      flags: document.querySelectorAll('.oc-place-head .oc-loc-flag--head').length,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      frames: (
        globalThis as unknown as { __headFrames: { top: number; height: number; photo: number; wash: number }[] }
      ).__headFrames,
    };
  });

async function open(context: BrowserContext, place: Place, theme: string) {
  const files: string[] = [];
  const { page, pageErrors } = await openLabPage(context, encodeURI(place.path), theme, async (tab) => {
    const note = (request: Request, end = ''): void => {
      const { protocol, pathname } = new URL(request.url());
      if (protocol === 'chrome-extension:' && pathname.startsWith('/places/')) files.push(pathname.slice(8) + end);
    };
    tab.on('requestfinished', note);
    tab.on('requestfailed', (request) => {
      note(request, ' (failed)');
    });
    await tab.addInitScript({ content: NOTE_FRAMES });
  });
  await page.waitForTimeout(300);
  return { page, pageErrors, files };
}

async function judge(context: BrowserContext, place: Place, theme: string, width: number): Promise<void> {
  const where = `${place.id}, ${theme}, ${String(width)} px`;
  const fault = (text: string): void => {
    faults.push(`${where}: ${text}`);
  };
  const { page, pageErrors, files } = await open(context, place, theme);
  const seen = await look(page);
  judged++;
  for (const error of pageErrors) fault(`an error on the page: ${error}`);
  const file = fileOf(place);
  const { photo, head } = seen;
  if (photo) seenWidths.add(`${place.id} ${String(width)}: ${String(Math.round(photo.width))}`);
  const isSide = place.isSide === true;

  if (file === null && photo) fault(`shows the photo ${photo.file}`);
  // A phone has no room beside the text of most places, so there a photo at the side may be away.
  if (file !== null && !photo && !(isSide && width < 1024)) fault('has no photo');
  if (photo && file !== null) {
    if (photo.file !== file) fault(`shows the photo ${photo.file}, not ${file}`);
    if (photo.title === '') fault('nothing names the landmark');
    const wantedWidth = isSide ? SIDE.width : (head?.width ?? 0);
    const wantedHeight = isSide ? SIDE.height : WIDE_HEIGHT;
    if ((!isSide || width >= 1024) && Math.abs(photo.width - wantedWidth) > 0.5)
      fault(`the photo is ${String(photo.width)} px wide, not ${String(wantedWidth)}`);
    if (photo.width < SIDE.narrowest - 0.5) fault(`the photo is only ${String(photo.width)} px wide`);
    if (Math.abs(photo.height - wantedHeight) > 0.5) fault(`the photo is ${String(photo.height)} px high`);
    if (Math.abs(photo.right - (head?.right ?? 0)) > 0.5) fault('the photo does not end where the head ends');
  }
  if (head && seen.textEnd > head.right + 0.5) fault('the text of the head ends past the head');
  // The text stands on a wide photo by design, and place-picture-contrast.mts measures it there.
  for (const { text, gap } of isSide ? seen.near : [])
    fault(`"${text}" is ${gap < 0 ? 'on' : `${gap.toFixed(1)} px from`} the photo`);
  const wanted = photo && file !== null ? `${file}.avif` : '';
  if (files.join() !== wanted) fault(`loads ${files.join(', ') || 'no picture file'}, not ${wanted || 'none'}`);
  if (seen.hasMark !== (place.isCity === true && file === null))
    fault(`the mark is ${seen.hasMark ? '' : 'not '}there`);
  if (head && seen.flags !== 1) fault(`${String(seen.flags)} flags stand in the head`);
  if (head && !photo && head.height > LOW_HEAD) fault(`the head without a photo is ${String(head.height)} px high`);
  if (seen.sideways > 0) fault(`the page is ${String(seen.sideways)} px wider than the window`);
  if (head) {
    const tops = new Set(seen.frames.map(({ top }) => top));
    const heights = new Set(seen.frames.map(({ height }) => height));
    const photos = new Set(seen.frames.map(({ photo: noted }) => noted));
    const washes = new Set(seen.frames.map(({ wash }) => wash));
    if (seen.frames.length === 0) fault('no frame was noted');
    if (photo && !isSide && washes.size > 1) fault(`the wash has the widths ${[...washes].join(', ')}`);
    if (photos.size > 1) fault(`the photo has the widths ${[...photos].join(', ')}`);
    if (heights.size > 1) fault(`the head has the heights ${[...heights].join(', ')}`);
    if (tops.size > 1) fault(`the list stands ${[...tops].join(', ')} px under the top of the head`);
  }
  if (out)
    await page.screenshot({ path: join(out, `${place.id}-${theme.replace('overclock-', '')}-${String(width)}.png`) });
  await page.close();
}

/** The credit opens from the photo, at the line of the photo, with its licence and its source. */
async function judgeCredit(context: BrowserContext, theme: string): Promise<void> {
  const { page } = await open(context, { id: 'india', path: INDIA, file: 'in' }, theme);
  const fault = (text: string): void => {
    faults.push(`credit, ${theme}: ${text}`);
  };
  judged++;
  await page
    .locator('.oc-place-picture')
    .click({ timeout: 3000 })
    .catch(() => {
      fault('the photo cannot be pressed');
    });
  const row = page.locator('[data-oc-picture-credit][aria-current]');
  await row.waitFor({ timeout: 3000 }).catch(() => undefined);
  if ((await row.count()) === 1) {
    const links = await row.locator('a').evaluateAll((found) => found.map((link) => (link as HTMLAnchorElement).href));
    if (!/^India/u.test((await row.textContent()) ?? '')) fault('the marked line is not the one of India');
    if (!links.some((href) => href.startsWith('https://creativecommons.org/'))) fault('the line has no licence link');
    if (!links.some((href) => href.startsWith('https://commons.wikimedia.org/'))) fault('the line has no source link');
    const isInView = await row.evaluate((line) => {
      const box = line.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight;
    });
    if (!isInView) fault('the line is out of view');
    await page.waitForTimeout(500);
    if (out) await page.screenshot({ path: join(out, `credit-${theme.replace('overclock-', '')}.png`) });
  } else fault('a click on the photo opens no credit');
  await page.close();
}

/** Off: the head of a place without a photo, and no picture file. The open page follows the switch at once. */
async function judgeSwitch(context: BrowserContext, theme: string): Promise<void> {
  const fault = (text: string): void => {
    faults.push(`switch, ${theme}: ${text}`);
  };
  judged++;
  const india = { id: 'india', path: INDIA, file: 'in' };
  const first = await open(context, india, theme);
  await saveSettings(context, { placePictures: false });
  await first.page.waitForTimeout(400);
  if ((await look(first.page)).photo) fault('the open page keeps its photo when the switch goes off');
  await first.page.close();

  const off = await open(context, india, theme);
  const seen = await look(off.page);
  if (seen.photo) fault('a page shows a photo while the switch is off');
  if (off.files.length > 0) fault(`a page loads ${off.files.join(', ')} while the switch is off`);
  if ((seen.head?.height ?? 0) > LOW_HEAD) fault('the head keeps the height of the photo');
  if (new Set(seen.frames.map(({ top }) => top)).size > 1) fault('the list moves while the switch is off');
  if (out) await off.page.screenshot({ path: join(out, `off-${theme.replace('overclock-', '')}.png`) });
  const rajkot = await open(context, { id: 'rajkot', path: `${INDIA}/city/Rajkot`, file: null }, theme);
  if ((await look(rajkot.page)).hasMark) fault('a city keeps its mark while the switch is off');
  await rajkot.page.close();

  await saveSettings(context, { placePictures: true });
  await off.page.waitForTimeout(600);
  if (!(await look(off.page)).photo || off.files.join() !== 'in.avif')
    fault('the photo does not come back with the switch');
  await off.page.close();
}

for (const width of widths) {
  const lab = await launchLab({
    build,
    viewport: { width, height: 900 },
    scale: 1.5,
    keepProfile: false,
    userSettings: false,
  });
  try {
    await serveOtherPlaces(lab.context);
    for (const theme of THEMES) {
      for (const place of PLACES) await judge(lab.context, place, theme, width);
      if (width === Math.max(...widths)) {
        await judgeCredit(lab.context, theme);
        await judgeSwitch(lab.context, theme);
      }
    }
  } finally {
    await lab.close();
  }
}

const ok = faults.length === 0 && judged > 0;
console.log(JSON.stringify({ ok, judged, photoWidths: [...seenWidths], faults }, null, 2));
process.exit(ok ? 0 : 1);
