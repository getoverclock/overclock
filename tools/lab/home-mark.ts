import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BrowserContext, Page, Worker } from 'playwright';

import { colorsOfMark, findHomeMark, HOME_MARKS, marksInPicker } from '../../src/themes/home-marks';
import { saveSettings } from './bar-style';
import { ensureMirror, launchLab, launchOfflineChromium, openLabPage } from './browser';
import { REPO_DIR } from './paths';

const WIDTHS = [1440, 1024, 430, 360] as const;
const LABELS = ['text', 'icons'] as const;
const HEIGHT = 900;
/** The largest drawing with the colour that needs the most of it: the slowest mark to get onto the bar. */
const SAVED = { homeMark: 'plaque', homeMarkColor: 'warm' } as const;

/** What the picker shows to a person with the mark `saved`. */
const tilesFor = (saved: string): readonly string[] =>
  marksInPicker(findHomeMark(saved), new Set()).map(({ id }) => id);

/** One look at the bar: the mark it holds and the left edge of its first tab, once per frame in which one changes. */
export interface MarkLook {
  readonly at: number;
  readonly mark: string | null;
  readonly firstTab: number | null;
}

/** What is wrong with the frames of a load; `isKept` tells whether an earlier page left the drawing ready. */
export function firstFrameFaults(looks: readonly MarkLook[], saved: string, isKept: boolean): string[] {
  const [first] = looks;
  if (!first) return ['the page never drew the bar'];
  const strangers = [...new Set(looks.map(({ mark }) => mark))].filter((mark) => mark !== null && mark !== saved);
  const places = looks.map(({ firstTab }) => firstTab).filter((left) => left !== null);
  const moves = places.filter((left, index) => index > 0 && Math.abs(left - (places[index - 1] ?? left)) > 0.5).length;
  return [
    ...strangers.map((mark) => `a frame shows ${String(mark)}, which nobody chose`),
    ...(looks.at(-1)?.mark === saved ? [] : [`the bar ends with ${String(looks.at(-1)?.mark)}, not ${saved}`]),
    ...(isKept && first.mark !== saved ? [`the first frame of the bar holds ${String(first.mark)}, not ${saved}`] : []),
    ...(moves > (isKept ? 0 : 1) ? [`the first tab moves ${String(moves)} times: ${places.join(', ')} px`] : []),
  ];
}

/** Runs before the page's own scripts. A string, because tsx wraps functions in a helper the page does not have. */
const RECORD = `(() => {
  if (window !== top) return;
  const looks = (window.ocMarkLooks = []);
  const look = () => {
    const bar = document.querySelector('header.oc-bar');
    if (bar && bar.getClientRects().length > 0) {
      const mark = bar.querySelector('[data-oc-home-mark]')?.dataset.ocHomeMark ?? null;
      const tab = [...bar.querySelectorAll('a.oc-nav__item')].find((node) => node.getClientRects().length > 0);
      const firstTab = tab ? Math.round(tab.getBoundingClientRect().left * 10) / 10 : null;
      const last = looks.at(-1);
      if (!last || last.mark !== mark || last.firstTab !== firstTab) looks.push({ at: performance.now(), mark, firstTab });
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
})();`;

async function workerOf(context: BrowserContext): Promise<Worker> {
  return context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
}

/** The drawings the background worker read from the package since the last call. */
async function readDrawings(context: BrowserContext): Promise<string[]> {
  const worker = await workerOf(context);
  return worker.evaluate<string[]>(`(() => {
    if (!self.ocReadDrawings) {
      const read = self.fetch;
      self.fetch = (...request) => {
        const mark = /home-marks\\/(.+)\\.json/.exec(String(request[0]))?.[1];
        if (mark) self.ocReadDrawings.push(mark);
        return read(...request);
      };
    }
    const seen = self.ocReadDrawings ?? [];
    self.ocReadDrawings = [];
    return seen;
  })()`);
}

const savedMark = async (context: BrowserContext): Promise<unknown> =>
  (await workerOf(context)).evaluate(
    `chrome.storage.sync.get('settings').then(({ settings }) => settings?.topBar?.homeMark)`,
  );

async function checkLoads(context: BrowserContext, theme: string): Promise<string[]> {
  const fails: string[] = [];
  await saveSettings(context, { theme, topBar: { ...SAVED, labels: 'text' } });
  await readDrawings(context);

  const load = async (name: string, isKept: boolean, wanted: readonly string[]): Promise<Page> => {
    const { page } = await openLabPage(context, '/problemset', theme, async (blank) => {
      await blank.addInitScript(RECORD);
    });
    await page.waitForTimeout(2000);
    const looks = await page.evaluate<MarkLook[]>('window.ocMarkLooks');
    const marks = await page.locator('[data-oc-home-mark]').count();
    const read = await readDrawings(context);
    fails.push(
      ...firstFrameFaults(looks, SAVED.homeMark, isKept).map((fault) => `${theme} ${name}: ${fault}`),
      ...(marks === 1 ? [] : [`${theme} ${name}: the page holds ${String(marks)} home marks, not 1`]),
      ...(read.join() === wanted.join()
        ? []
        : [`${theme} ${name}: the drawings ${read.join() || 'none'} were read, not ${wanted.join() || 'none'}`]),
    );
    return page;
  };

  const before = (await openLabPage(context, '/problemset', theme)).page;
  await before.evaluate(`localStorage.removeItem('oc-bar-style')`);
  await before.close();
  await (await workerOf(context)).evaluate(`chrome.storage.local.remove('homeMarkDrawing')`);
  await readDrawings(context);
  await (await load('first load', false, [SAVED.homeMark])).close();
  await (await load('next load', true, [])).close();
  return fails;
}

async function openPicker(page: Page): Promise<void> {
  await page.locator('.oc-tools > .oc-bar__icon-button').click();
  await page.locator('.oc-settings-panel[open]').waitFor();
  await page.locator('.oc-home-mark-tile[aria-checked="true"] svg').first().waitFor();
  // The drawings come together, so all of them are there with the last one.
  await page.locator('.oc-home-mark-tile .oc-home-mark').last().waitFor();
}

const markOnBar = (page: Page): Promise<string | null> =>
  page
    .locator('header.oc-bar:not([data-oc-bar-preview] *) > .oc-home > [data-oc-home-mark]')
    .first()
    .getAttribute('data-oc-home-mark');

/** The keys of the picker on the real page: they try a mark, bring the saved one back, and keep one. */
async function checkPicker(context: BrowserContext, theme: string): Promise<string[]> {
  const fails: string[] = [];
  const expect = (what: string, seen: unknown, wanted: unknown): void => {
    if (seen !== wanted) fails.push(`${theme} picker: ${what} is ${String(seen)}, not ${String(wanted)}`);
  };
  await saveSettings(context, { theme, topBar: { homeMark: 'tile', homeMarkColor: 'plain', labels: 'text' } });
  const { page } = await openLabPage(context, '/problemset', theme);
  await readDrawings(context);
  await openPicker(page);
  expect('the number of drawings that were read', new Set(await readDrawings(context)).size, tilesFor('tile').length);
  await page.locator('.oc-home-mark-tile[aria-checked="true"]').focus();
  await page.keyboard.press('ArrowRight');
  expect('the mark on the bar after Right', await markOnBar(page), 'stripes');
  const rings = await page.evaluate<string[]>(
    `[document.activeElement, document.activeElement.firstElementChild].map((el) => getComputedStyle(el).outlineStyle)`,
  );
  expect('the ring of the tile and of its piece of the bar', rings.join(), 'none,solid');
  await page.keyboard.press('ArrowDown');
  const below = await page.evaluate('document.activeElement.dataset.homeMark');
  expect('the mark on the bar after Down', await markOnBar(page), below);
  expect('the saved mark while others are tried', await savedMark(context), 'tile');
  await page.keyboard.press('Escape');
  expect('the mark on the bar after Escape', await markOnBar(page), 'tile');
  expect('the panel after Escape', await page.locator('.oc-settings-panel[open]').count(), 1);
  await page.keyboard.press('End');
  const last = await page.evaluate<string>('document.activeElement.dataset.homeMark');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  expect('the saved mark after Enter', await savedMark(context), last);
  expect('the mark on the bar after Enter', await markOnBar(page), last);
  expect('the tile with the focus after Enter', await page.evaluate('document.activeElement.dataset.homeMark'), last);
  await page.keyboard.press('Escape');
  await page.locator('.oc-settings-panel[open]').waitFor({ state: 'detached', timeout: 5000 });
  await page.close();
  return fails;
}

const settle = async (page: Page): Promise<void> => {
  await page.waitForTimeout(200);
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
};

/** Every mark at every width: its place, its line, the room to its neighbours, and the place of the bar itself. */
async function checkPlaces(context: BrowserContext, theme: string, marks: readonly string[]): Promise<string[]> {
  const probe = readFileSync(join(REPO_DIR, 'tools', 'lab', 'checks', 'bar-style.js'), 'utf8');
  const fails: string[] = [];
  const pages: Page[] = [];
  // A page that scrolls and one that does not, which has no tab of its own.
  for (const path of ['/problemset', '/this-page-does-not-exist']) {
    const { page } = await openLabPage(context, path, theme, async (blank) => {
      await blank.addInitScript({ content: probe });
    });
    pages.push(page);
  }
  for (const homeMark of marks) {
    for (const labels of LABELS) {
      await saveSettings(context, { theme, topBar: { homeMark, homeMarkColor: 'plain', labels } });
      for (const width of WIDTHS) {
        const lefts: number[] = [];
        for (const page of pages) {
          await page.setViewportSize({ width, height: HEIGHT });
          await page
            .locator(`header.oc-bar > .oc-home > [data-oc-home-mark="${homeMark}"]`)
            .waitFor({ state: 'attached', timeout: 5000 });
          await settle(page);
          const found = await page.evaluate<string[]>(
            page === pages[0]
              ? `[...window.__ocBar.geometry({ minHit: 32 }).fails, ...window.__ocBar.marker().fails]`
              : `window.__ocBar.geometry({ minHit: 32 }).fails`,
          );
          const where = `${theme} ${homeMark} ${String(width)} ${labels} ${new URL(page.url()).pathname}`;
          fails.push(...found.map((fault) => `${where}: ${fault}`));
          lefts.push(await page.evaluate<number>('window.__ocBar.barBox().left'));
        }
        if (Math.abs((lefts[0] ?? 0) - (lefts[1] ?? 0)) > 0.5)
          fails.push(`${theme} ${homeMark} ${String(width)}: the bar starts at ${lefts.join(' px and at ')} px`);
      }
    }
  }
  for (const page of pages) await page.close();
  return fails;
}

interface Picture {
  readonly label: string;
  readonly image: Buffer;
}

async function writeSheet(file: string, columns: number, pictures: readonly Picture[]): Promise<string> {
  const cells = pictures.map(
    ({ label, image }) =>
      `<figure><img src="data:image/png;base64,${image.toString('base64')}"><figcaption>${label}</figcaption></figure>`,
  );
  const browser = await launchOfflineChromium({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    await page.setContent(`<!doctype html><style>
      body { margin: 12px; font: 12px system-ui, sans-serif; background: #8a8a90; }
      main { display: grid; grid-template-columns: repeat(${String(columns)}, minmax(0, 1fr)); gap: 10px; }
      figure { margin: 0; } img { display: block; max-width: 100%; } figcaption { padding: 2px; }
    </style><main>${cells.join('')}</main>`);
    writeFileSync(file, await page.screenshot({ fullPage: true }));
    return file;
  } finally {
    await browser.close();
  }
}

/** The pictures a person judges: every mark in the real bar, the short forms, the colours, and the open picker. */
async function takePictures(context: BrowserContext, out: string): Promise<string[]> {
  mkdirSync(out, { recursive: true });
  const files: string[] = [];
  const barOf = async (page: Page, homeMark: string, homeMarkColor: string, width: number): Promise<Buffer> => {
    await saveSettings(context, { topBar: { homeMark, homeMarkColor, labels: 'text' } });
    // Chrome takes at most 120 writes of synced settings in a minute.
    await page.waitForTimeout(400);
    await page.locator(`header.oc-bar > .oc-home > [data-oc-home-mark="${homeMark}"]`).waitFor({ state: 'attached' });
    await page.setViewportSize({ width, height: 500 });
    await settle(page);
    const box = await page.locator('header.oc-bar').first().boundingBox();
    const left = Math.max(0, (box?.x ?? 0) - 8);
    return page.screenshot({ clip: { x: left, y: 0, width: Math.min(width - left, 620), height: 64 } });
  };
  for (const theme of ['overclock-dark', 'overclock-light']) {
    await saveSettings(context, { theme });
    const { page } = await openLabPage(context, '/problemset', theme);
    for (const [name, width, columns] of [
      ['all', 1440, 2],
      ['short', 360, 4],
    ] as const) {
      const pictures: Picture[] = [];
      for (const { id } of HOME_MARKS) pictures.push({ label: id, image: await barOf(page, id, 'plain', width) });
      files.push(await writeSheet(join(out, `${name}-${theme}.png`), columns, pictures));
    }
    await page.close();
  }
  const colors: Picture[] = [];
  for (const theme of ['overclock-dark', 'overclock-light', 'solarized-light']) {
    await saveSettings(context, { theme });
    const { page } = await openLabPage(context, '/problemset', theme);
    for (const id of ['tile', 'ringside', 'code-element', 'fold', 'neon', 'plaque'])
      for (const color of colorsOfMark(findHomeMark(id)))
        colors.push({ label: `${id} ${color} ${theme}`, image: await barOf(page, id, color, 1440) });
    await page.close();
  }
  files.push(await writeSheet(join(out, 'colors.png'), 4, colors));
  for (const [theme, width] of [
    ['overclock-dark', 1440],
    ['overclock-dark', 360],
    ['overclock-light', 1440],
  ] as const) {
    await saveSettings(context, { theme, topBar: { homeMark: 'ringside', homeMarkColor: 'plain', labels: 'text' } });
    const { page } = await openLabPage(context, '/problemset', theme);
    await page.setViewportSize({ width, height: HEIGHT });
    await settle(page);
    await openPicker(page);
    await page.locator('[data-home-mark="plaque"]').focus();
    await page.keyboard.press('ArrowLeft');
    await page.locator('.oc-home-mark-setting').evaluate((node) => {
      node.scrollIntoView({ block: 'start' });
    });
    await settle(page);
    for (const part of ['', '-colors']) {
      if (part) {
        await page.locator('.oc-home-mark-choices').last().scrollIntoViewIfNeeded();
        await settle(page);
      }
      const file = join(out, `picker-${theme}-${String(width)}${part}.png`);
      await page.screenshot({ path: file });
      files.push(file);
    }
    await page.close();
  }
  return files;
}

export interface HomeMarkReport {
  readonly ok: boolean;
  readonly marks: number;
  readonly fails: readonly string[];
  readonly files?: readonly string[];
}

/**
 * The gate for the home mark (D177). The first frame with the bar holds the saved mark and nothing moves after it, a page
 * holds one mark and reads no other drawing, every mark fits at every width on the line of the tabs, and the keys of the
 * picker try, keep and give up a mark. With `out` it also takes the pictures.
 */
export async function checkHomeMarks(options: {
  readonly build: string;
  readonly themes: readonly string[];
  readonly marks?: readonly string[];
  readonly out?: string;
}): Promise<HomeMarkReport> {
  await ensureMirror();
  const marks = options.marks ?? HOME_MARKS.map(({ id }) => id);
  const lab = await launchLab({
    build: options.build,
    viewport: { width: 1440, height: HEIGHT },
    scale: options.out ? 2 : 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    if (options.out)
      return { ok: true, marks: marks.length, fails: [], files: await takePictures(lab.context, options.out) };
    const fails: string[] = [];
    for (const theme of options.themes) {
      fails.push(...(await checkLoads(lab.context, theme)));
      fails.push(...(await checkPicker(lab.context, theme)));
      fails.push(...(await checkPlaces(lab.context, theme, marks)));
    }
    return { ok: fails.length === 0 && options.themes.length > 0, marks: marks.length, fails };
  } finally {
    await lab.close();
  }
}
