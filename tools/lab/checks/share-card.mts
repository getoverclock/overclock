/**
 * The share window of a new rank (D288) in a real browser. It fails when Share does not open it, when a control leaves
 * the window or stands on another one, when the keys, the focus or Esc do not behave, when the card stays empty, when
 * Copy or Save gives no picture, when the photo of Codeforces hides a part of the face or comes back after Remove, when
 * some places have a logo and others not, when the window waits for a slow Codeforces, when a poster stays empty, when
 * Winter Night loses a credit line, lets a long handle leave the picture, is not the first one or takes the place of a
 * saved choice, when something moves because the rating history comes late or not at all, and when a profile page loads
 * the code or a picture of the window before somebody asks for it. With `--store` the build is one of
 * `pnpm lab build <name> --store-logo`, where every place is a plain name.
 *
 * pnpm lab derive-profiles && pnpm exec tsx tools/lab/checks/share-card.mts <lab build> [--out <folder for pictures>]
 *   [--store] [--parts use,winter,photo,sizes,edge,people,history,themes]
 */
import { mkdirSync } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Locator, Page } from 'playwright';
import { PNG } from 'pngjs';

import { SHAPES } from '../../../src/platforms/codeforces/features/share-card/card-model';
import { PLACES } from '../../../src/platforms/codeforces/features/share-card/places';
import { WINTER_SHAPES } from '../../../src/platforms/codeforces/features/share-card/posters/winter-night-layout';
import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { launchLab } from '../browser';
import { NEW_ACCOUNTS, openAsNewAccount } from '../new-account';
import { REPO_DIR } from '../paths';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, parts: { type: 'string' }, store: { type: 'boolean', default: false } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const parts = options.parts?.split(',');

const { handle } = NEW_ACCOUNTS.newbie;
const CONTEST_AT = 1_700_000_000;
const WINDOW = 'dialog.oc-share';
const PHOTO_URL = 'https://userpic.codeforces.org/1/title/drawn.png';
const DRAWN_WITHIN_MS = 30_000;
const LAPTOP = { width: 1280, height: 586 };

interface Person {
  /** Lower rating limits of the rank before, null for a first rating, and of the new one. */
  readonly best: number | null;
  readonly rank: number;
  readonly was: number;
  readonly now: number;
  /** Rated contests up to the one that brought the rank. */
  readonly contests: number;
  readonly contest: string;
  /** Codeforces answers as for a person who never had a rating. */
  readonly isUnrated?: true;
  /** The handle as the API writes it, for the card only. */
  readonly apiHandle?: string;
}
const SPECIALIST: Person = {
  best: 1200,
  rank: 1400,
  was: 1371,
  now: 1408,
  contests: 40,
  contest: 'Example Round 1069 (Div. 2)',
};
const PEOPLE: Readonly<Record<string, Person>> = {
  specialist: SPECIALIST,
  'first contest': { ...SPECIALIST, best: null, rank: 0, was: 0, now: 512, contests: 1 },
  'without rating': { ...SPECIALIST, best: null, rank: 0, was: 0, now: 512, contests: 1, isUnrated: true },
  'third contest': { ...SPECIALIST, best: 0, rank: 1200, was: 1150, now: 1212, contests: 3 },
  'longest texts': {
    ...{ best: 2400, rank: 2600, was: 2561, now: 2634, contests: 400 },
    contest: 'Example Round 999 (Div. 1 + Div. 2, based on the Final of an Olympiad With a Very Long Name 2025-2026)',
  },
};

const faults: string[] = [];
let judged = 0;
function expect(isTrue: boolean, fault: string): void {
  judged++;
  if (!isTrue) faults.push(fault);
}

interface WorkerChrome {
  chrome: {
    storage: {
      sync: { set(items: Record<string, unknown>): Promise<void> };
      local: { remove(keys: string[]): Promise<void>; set(items: Record<string, unknown>): Promise<void> };
    };
  };
}

/** Every result of a contest, a few megabytes for a large round. No poster of the window needs it. */
const RESULT_LIST = '/api/contest.ratingChanges';

/** The files of Winter Night that any page asked for. The page's own list of resources does not name them. */
const winterFiles: string[] = [];

/** A part that fails half-way leaves its browser open, and an open browser keeps the slot and the whole check. */
const openLabs: { close(): Promise<void> }[] = [];

async function launch(person: Person, titlePhoto?: string) {
  const lab = await launchLab({
    build: build ?? '',
    viewport: LAPTOP,
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  openLabs.push(lab);
  const { context } = lab;
  const { was, now, contests, contest, isUnrated, apiHandle } = person;
  await context.addInitScript('globalThis.__name = (f) => f');
  // The page that shows the moment notes for how long the profile card has the button. Without it only the menu has it.
  await context.addInitScript(
    `if (location.hostname === '127.0.0.1') localStorage.setItem('oc-replay-button-until', '${handle.toLowerCase()}:${String(Date.now() + 86_400_000)}')`,
  );
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const history = Array.from({ length: contests }, (_, at) => {
    const isLast = at === contests - 1;
    const step = contests > 1 ? Math.round((was * at) / (contests - 1)) : 0;
    const next = isLast ? now : Math.round((was * (at + 1)) / (contests - 1));
    return {
      ...{ contestId: at + 1, contestName: isLast ? contest : `Example Round ${String(at + 1)}`, handle, rank: 214 },
      ...{ ratingUpdateTimeSeconds: CONTEST_AT - (contests - 1 - at) * 86_400, oldRating: step, newRating: next },
    };
  });
  await context.route(
    (url) => url.pathname === '/api/user.rating',
    (route) => route.fulfill({ json: { status: 'OK', result: isUnrated ? [] : history } }),
  );
  context.on('request', (request) => {
    if (/\/(?:share-pictures|fonts\/garamond)/.test(request.url())) winterFiles.push(request.url());
    if (new URL(request.url()).pathname === RESULT_LIST) faults.push(`the page asks for ${RESULT_LIST}`);
  });
  // The mirror knows the lowest rating of this person only, and an older rating hides the button that plays it again.
  await context.route(
    (url) => url.pathname === '/api/user.info',
    async (route) => {
      const response = await route.fetch();
      const given = (await response.text()).replaceAll('"rating":372', `"rating":${String(now)}`);
      const named = apiHandle ? given.replace(/"handle":"[^"]*"/, `"handle":"${apiHandle}"`) : given;
      const body = isUnrated ? named.replaceAll(/"(?:rating|maxRating|rank|maxRank)":[^,}]*,?/g, '') : named;
      await route.fulfill({
        body: titlePhoto ? body.replace(/"titlePhoto":"[^"]*"/, `"titlePhoto":"${titlePhoto}"`) : body,
      });
    },
  );
  return lab;
}

/** What a page finds stored from an earlier window: nothing, all of it, or this. */
type Choices = 'none' | 'kept' | { readonly poster: string };

/** A new rank that may be watched again. Watching it takes the button off the profile, so every page asks for this. */
async function mayWatchAgain(
  context: BrowserContext,
  { best, rank, was, now, contest }: Person,
  choices: Choices,
): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(
    async ([key, record, stored]) => {
      const { sync, local } = (globalThis as unknown as WorkerChrome).chrome.storage;
      if (stored !== 'kept') await local.remove(['shareCard', key.replace('rankRecord', 'shareCardTurnedOn')]);
      if (typeof stored === 'object') await local.set({ shareCard: stored });
      await sync.set({ [key]: record });
    },
    [
      `rankRecord:${handle}`,
      {
        best: rank,
        since: 100,
        last: {
          ...{ was, now, from: best, to: rank, contest, contestAt: CONTEST_AT },
          shownAt: Date.now(),
        },
      },
      choices,
    ] as const,
  );
}

async function openProfile(
  context: BrowserContext,
  person: Person,
  theme: string,
  choices: Choices = 'none',
): Promise<Page> {
  await mayWatchAgain(context, person, choices);
  const account = { ...NEW_ACCOUNTS.newbie, rating: person.now };
  const { page, pageErrors } = await openAsNewAccount(context, account, `/profile/${handle}`, theme, {
    wait: 'quiet',
    edit: (html) => html.replaceAll('>372<', `>${String(person.now)}<`),
  });
  page.on('pageerror', (error) => faults.push(`page error: ${error.message}`));
  for (const error of pageErrors) faults.push(`page error: ${error}`);
  return page;
}

/** Plays the moment again, goes to its end and presses Share. */
async function openWindow(page: Page, where: string): Promise<boolean> {
  // Classic keeps the profile of Codeforces, so the moment is found with the search there.
  if (where.startsWith('classic')) {
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('relive', { delay: 40 });
    await page.getByText('Relive your promotion').first().waitFor({ timeout: 10_000 });
    await page.keyboard.press('Enter');
  } else await page.locator('.oc-pc-relive').getByRole('button').click();
  await page.locator('dialog.oc-rank-up').waitFor({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await page.mouse.move(300, 200);
  await page.mouse.move(320, 220);
  await page.evaluate((selector) => {
    const time = globalThis as unknown as { shareStoodAfter?: number };
    delete time.shareStoodAfter;
    addEventListener(
      'click',
      ({ timeStamp }) => {
        const watch = new MutationObserver(() => {
          if (!document.querySelector(`${selector}[open]`)) return;
          watch.disconnect();
          requestAnimationFrame(() => (time.shareStoodAfter = performance.now() - timeStamp));
        });
        watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
      },
      { capture: true, once: true },
    );
  }, WINDOW);
  await page.getByRole('button', { name: 'Share', exact: true }).click({ timeout: 10_000 });
  const isOpen = await page.waitForSelector(WINDOW, { timeout: 10_000 }).then(
    () => true,
    () => false,
  );
  expect(isOpen, `${where}: Share opens nothing`);
  if (isOpen) await allDrawn(page, where);
  return isOpen;
}

async function allDrawn(page: Page, where: string): Promise<void> {
  const isDrawn = await page
    .waitForFunction(
      (selector) => {
        // A poster without its facts is not offered: it is hidden, or its button waits and cannot be pressed.
        const cards = [...document.querySelectorAll<HTMLCanvasElement>(`${selector} canvas`)].filter(
          (canvas) => canvas.checkVisibility() && !canvas.closest('button:disabled'),
        );
        return cards.length > 1 && cards.every((canvas) => canvas.width !== 300);
      },
      WINDOW,
      { timeout: DRAWN_WITHIN_MS },
    )
    .then(
      () => true,
      () => false,
    );
  expect(isDrawn, `${where}: a card stays empty`);
  expect(
    !(await page.getByText(/could not be drawn/).isVisible()),
    `${where}: the window says that the card was not drawn`,
  );
  // While it opens the window is clear by design.
  await page.evaluate(
    (selector) =>
      Promise.all(
        (document.querySelector(selector)?.getAnimations({ subtree: true }) ?? []).map((one) =>
          one.finished.catch(() => null),
        ),
      ).then(() => null),
    WINDOW,
  );
}

async function judgeLayout(page: Page, where: string): Promise<void> {
  const seen = await page.evaluate((selector) => {
    const dialog = document.querySelector(selector);
    if (!dialog) return null;
    const box = dialog.getBoundingClientRect();
    const main = dialog.querySelector('.oc-share__main')?.getBoundingClientRect();
    const controls = [...dialog.querySelectorAll<HTMLElement>('button, input:not([type=file]), textarea')].filter(
      (node) => node.checkVisibility() && !node.closest('.oc-share__posters, .oc-share__places'),
    );
    // The part of a control that its scrolling list shows; the rest is behind the buttons and nobody sees it.
    const shownBox = (node: HTMLElement) => {
      const own = node.getBoundingClientRect();
      const list = node.closest('.oc-share__page')?.getBoundingClientRect();
      const bottom = Math.min(own.bottom, list?.bottom ?? Infinity);
      return { left: own.left, right: own.right, top: own.top, bottom };
    };
    const boxes = controls
      .map((node) => ({
        name:
          node.getAttribute('aria-label') ??
          (node instanceof HTMLInputElement ? node.labels?.[0]?.textContent : node.textContent) ??
          '',
        box: shownBox(node),
      }))
      .filter(({ box }) => box.bottom > box.top);
    const isWide = innerWidth > 720;
    const { backgroundColor, opacity } = getComputedStyle(dialog);
    const paper = document.createElement('canvas').getContext('2d');
    if (paper) {
      paper.fillStyle = backgroundColor;
      paper.fillRect(0, 0, 1, 1);
    }
    const cover = (Number(opacity) * (paper?.getImageData(0, 0, 1, 1).data[3] ?? 0)) / 255;
    const card = dialog.querySelector('.oc-share__view')?.getBoundingClientRect();
    return {
      onCard: boxes
        .filter(
          (one) =>
            card &&
            one.box.left < card.right - 1 &&
            one.box.right > card.left + 1 &&
            one.box.top < card.bottom - 1 &&
            one.box.bottom > card.top + 1,
        )
        .map(({ name }) => name.trim()),
      cover,
      isInside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
      wide: dialog.scrollWidth - dialog.clientWidth,
      isMainSeen: main !== undefined && main.top >= box.top && main.bottom <= box.bottom,
      nameless: boxes.filter(({ name }) => !name.trim()).length,
      hits: isWide
        ? boxes.flatMap((a, at) =>
            boxes
              .slice(at + 1)
              .filter(
                (b) =>
                  a.box.left < b.box.right - 1 &&
                  b.box.left < a.box.right - 1 &&
                  a.box.top < b.box.bottom - 1 &&
                  b.box.top < a.box.bottom - 1,
              )
              .map((b) => `${a.name.trim()} on ${b.name.trim()}`),
          )
        : [],
    };
  }, WINDOW);
  expect(seen !== null, `${where}: the window is gone`);
  if (!seen) return;
  expect(seen.isInside, `${where}: the window is larger than the page`);
  expect(seen.cover === 1, `${where}: the page behind shows through the window (${String(seen.cover)})`);
  expect(seen.onCard.length === 0, `${where}: a control covers a part of the card: ${seen.onCard.join('; ')}`);
  expect(seen.wide <= 0, `${where}: the window scrolls sideways by ${String(seen.wide)} px`);
  expect(seen.isMainSeen, `${where}: the main button is out of sight`);
  expect(seen.nameless === 0, `${where}: ${String(seen.nameless)} controls have no name`);
  expect(seen.hits.length === 0, `${where}: ${seen.hits.join('; ')}`);
}

const picture = async (page: Page, name: string): Promise<void> => {
  if (out) await page.screenshot({ path: join(out, `${name}.png`) });
};
const focused = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const node = document.activeElement;
    return (node?.getAttribute('aria-label') ?? node?.textContent ?? '').trim();
  });
const loadedCode = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map(({ name }) => name)
      .filter((name) => name.includes('share-')),
  );

/** The whole way of one person: nothing early, keys, the parts, Copy, Save, Esc. */
async function use(): Promise<void> {
  const { context, close } = await launch(SPECIALIST);
  for (const theme of ['overclock-dark', 'overclock-light', 'classic']) {
    const page = await openProfile(context, SPECIALIST, theme);
    expect((await loadedCode(page)).length === 0, `${theme}: a profile page loads the share window unasked`);
    if (!(await openWindow(page, theme))) continue;
    await judgeLayout(page, theme);
    await picture(page, `window-${theme}`);
    expect((await focused(page)) === 'Copy picture', `${theme}: the focus is on "${await focused(page)}"`);

    await page.keyboard.press('Enter');
    await page.getByText(/^Copied\./).waitFor({ timeout: DRAWN_WITHIN_MS });
    const copied = await page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const image = await createImageBitmap((await item?.getType('image/png')) ?? new Blob());
      return [image.width, image.height].join('x');
    });
    expect(copied === '2160x2700', `${theme}: Copy gives ${copied}`);

    await page
      .getByRole('radio', { name: 'More places' })
      .or(page.getByRole('button', { name: 'More places' }))
      .click();
    await page.waitForTimeout(500);
    const offered = await page.evaluate((selector) => {
      const menu = document.querySelector<HTMLElement>(`${selector} #oc-share-places`);
      const box = menu?.getBoundingClientRect();
      const names = [...document.querySelectorAll<HTMLElement>(`${selector} [role=radio]`)]
        .filter((node) => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .map((node) => node.textContent.trim());
      const logos = [...document.querySelectorAll<HTMLImageElement>(`${selector} [role=radio] img`)];
      return {
        logos: logos.length,
        broken: logos.filter((logo) => !logo.complete || logo.naturalWidth === 0).length,
        isOpen: menu?.matches(':popover-open') === true && getComputedStyle(menu).opacity === '1',
        isInside: !!box && box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        names,
      };
    }, WINDOW);
    expect(offered.isOpen && offered.isInside, `${theme}: More places is not open, or leaves the window`);
    const names = Object.values(PLACES).map(({ name }) => name);
    expect(
      offered.names.toSorted().join() === names.toSorted().join(),
      `${theme}: the places are ${offered.names.join(', ')}`,
    );
    expect(
      offered.logos === 0 || (!options.store && offered.logos === names.length),
      `${theme}: ${String(offered.logos)} of ${String(names.length)} places have a logo`,
    );
    expect(offered.broken === 0, `${theme}: ${String(offered.broken)} logos did not load`);
    await picture(page, `places-${theme}`);
    await page.keyboard.press('Escape');
    expect((await page.locator(WINDOW).count()) === 1, `${theme}: Esc in a menu closes the window`);

    await page.getByRole('button', { name: 'Story', exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: DRAWN_WITHIN_MS }),
      page.getByRole('button', { name: 'Save picture' }).click(),
    ]);
    const { size } = await stat(await download.path());
    expect(size > 50_000 && size < 5_000_000, `${theme}: the saved picture has ${String(size)} bytes`);

    await page.getByRole('button', { name: /^What is on it/ }).click();
    expect((await focused(page)) === 'Back', `${theme}: the focus does not go to the list of parts`);
    await judgeLayout(page, `${theme}, parts`);
    await picture(page, `parts-${theme}`);
    expect(
      (await page.getByText('Always on').filter({ visible: true }).count()) === 1,
      `${theme}: the only name can go off`,
    );
    await page.getByRole('switch', { name: 'Overclock mark' }).click();
    await page.getByRole('button', { name: 'Back' }).click();

    for (let press = 0; press < 30; press++) {
      await page.keyboard.press('Tab');
      const isInside = await page.evaluate(
        (selector) => document.activeElement === document.body || !!document.activeElement?.closest(selector),
        WINDOW,
      );
      if (isInside) continue;
      faults.push(`${theme}: Tab leaves the window`);
      break;
    }
    await page.keyboard.press('Escape');
    const isClosed = await page.waitForSelector(WINDOW, { state: 'detached', timeout: 5000 }).then(
      () => true,
      () => false,
    );
    expect(isClosed, `${theme}: Esc does not close the window`);
    expect((await page.locator('dialog.oc-rank-up').count()) === 1, `${theme}: Esc closes the moment behind too`);
    if (await openAgain(page))
      expect(
        !(await page.getByRole('switch', { name: 'Overclock mark', includeHidden: true }).isChecked()),
        `${theme}: the window forgets what was off`,
      );
    await page.close();
  }
  await close();
}

async function openAgain(page: Page): Promise<boolean> {
  await page.mouse.move(340, 240);
  await page.getByRole('button', { name: 'Share', exact: true }).click({ timeout: 10_000 });
  return page.waitForSelector(WINDOW, { timeout: 10_000 }).then(
    () => true,
    () => false,
  );
}

const WINTER_PEOPLE: Readonly<Record<string, Person>> = {
  specialist: { ...SPECIALIST, contests: 43 },
  // The widest handle that Codeforces takes, under the longest title.
  'international-grandmaster': {
    ...{ best: 2400, rank: 2600, was: 2561, now: 2634, contests: 400, contest: SPECIALIST.contest },
    apiHandle: 'W'.repeat(24),
  },
  tourist: { ...SPECIALIST, best: 3000, rank: 4000, was: 3950, now: 4009, contests: 300 },
};
const SHAPE_NAMES = { post: 'Post', story: 'Story', wide: 'Wide', square: 'Square', tall: 'Tall' } as const;
const chosenPoster = (page: Page): Promise<string> =>
  page.locator(`${WINDOW} .oc-share__posters [aria-pressed=true]`).innerText();

/**
 * How many pixels of the card differ from the painting alone: in the room of the credit lines, in the room of the mark,
 * where the widest handle starts, and in the outer 40 px at both sides, where no word may stand.
 */
async function addedToPainting(page: Page, shape: keyof typeof SHAPES, lines: 1 | 2, painting: string) {
  const { credit, x, isCentred, widestName, oneLine, twoLines, ranks } = WINTER_SHAPES[shape];
  const { cut, title, name } = lines === 1 ? oneLine : twoLines;
  const [titleSize] = ranks['international-grandmaster'] ?? [0];
  const nameAt = title + (lines - 1) * Math.round(titleSize * 0.86) + name[0];
  const [width, height] = SHAPES[shape];
  const left = isCentred ? x - 300 : x;
  return page.evaluate(
    async ([selector, data, cut, size, boxes]) => {
      const card = document.querySelector<HTMLCanvasElement>(selector);
      const image = new Image();
      image.src = `data:image/avif;base64,${data}`;
      await image.decode();
      // The same steps as the card, or the scaling alone moves some stars.
      const whole = document.createElement('canvas');
      whole.width = image.naturalWidth;
      whole.height = image.naturalHeight;
      whole.getContext('2d')?.drawImage(await createImageBitmap(image), 0, 0);
      const alone = document.createElement('canvas');
      alone.width = card?.width ?? 0;
      alone.height = card?.height ?? 0;
      const g = alone.getContext('2d');
      if (!card || !g) return null;
      g.imageSmoothingQuality = 'high';
      g.scale(alone.width / size[0], alone.height / size[1]);
      g.drawImage(whole, ...cut, 0, 0, ...size);
      const scale = alone.width / size[0];
      const count = ([left, top, wide, high]: readonly [number, number, number, number]): number => {
        const box = [left, top, wide, high].map((value) => Math.round(value * scale)) as [
          number,
          number,
          number,
          number,
        ];
        const drawn = card.getContext('2d')?.getImageData(...box).data ?? [];
        const without = g.getImageData(...box).data;
        let differs = 0;
        for (let at = 0; at < without.length; at += 4)
          if ([0, 1, 2].some((channel) => Math.abs((drawn[at + channel] ?? 0) - (without[at + channel] ?? 0)) > 30))
            differs++;
        return differs;
      };
      return {
        isShape: Math.abs(card.width / card.height - size[0] / size[1]) < 0.01,
        credit: boxes.credit.map(count),
        mark: count(boxes.mark),
        handleStart: count(boxes.handleStart),
        sides: count([0, 0, 40, size[1]]) + count([size[0] - 40, 0, 40, size[1]]),
      };
    },
    [
      `${WINDOW} .oc-share__view`,
      painting,
      cut,
      [width, height],
      {
        credit: [
          [left, credit - 20, 600, 26],
          [left, credit + 10, 600, 26],
        ],
        mark: [width - 230, credit + 5, 160, 34],
        handleStart: [isCentred ? x - widestName / 2 : x, nameAt - 24, 60, 24],
      },
    ] as const,
  );
}

/** Winter Night: the first picture, its files, its credit lines in every shape, the longest handle, honest switches. */
async function winter(): Promise<void> {
  const painting = (await readFile(join(REPO_DIR, 'public/share-pictures/winter-night.avif'))).toString('base64');
  for (const [name, person] of Object.entries(WINTER_PEOPLE)) {
    const { context, close } = await launch(person);
    for (const theme of ['overclock-dark', 'overclock-light']) {
      const where = `Winter Night, ${name}, ${theme}`;
      winterFiles.length = 0;
      const page = await openProfile(context, person, theme);
      const early = [...(await loadedCode(page)), ...winterFiles];
      expect(early.length === 0, `${where}: the page loads ${early.join(', ')} before the window opens`);
      if (!(await openWindow(page, where))) continue;
      const files = winterFiles.map((file) => file.split('/').at(-1));
      for (const file of ['winter-night.avif', `gold-${name}.avif`, 'garamond-500.woff2'])
        expect(files.includes(file), `${where}: ${file} is not among the loaded files, so the check of them is blind`);
      expect((await chosenPoster(page)) === 'Winter Night', `${where}: starts with ${await chosenPoster(page)}`);
      expect(!(await page.getByRole('button', { name: /photo/i }).first().isVisible()), `${where}: offers a photo`);

      for (const hasMark of [true, false]) {
        await page.getByRole('button', { name: /^What is on it/ }).click();
        const mark = page.getByRole('switch', { name: 'Overclock mark' });
        if ((await mark.isChecked()) !== hasMark) await mark.click();
        const switches = page.locator(`${WINDOW} .oc-share__parts .oc-settings__row`).filter({ visible: true });
        const shown = (await switches.allInnerTexts()).map((text) => text.split('\n')[0]?.trim());
        expect(shown.join() === 'Handle,Overclock mark', `${where}: the parts are ${shown.join(', ')}`);
        if (hasMark) await picture(page, `winter-${name}-${theme}-parts`);
        await page.getByRole('button', { name: 'Back' }).click();
        for (const shape of ['post', 'story', 'wide', 'square', 'tall'] as const) {
          const isInMenu = shape === 'square' || shape === 'tall';
          if (isInMenu) await page.locator(`${WINDOW} [popovertarget=oc-share-shapes]`).click();
          await page
            .locator(isInMenu ? '#oc-share-shapes button' : '.oc-share__shapes > button', {
              hasText: SHAPE_NAMES[shape],
            })
            .click();
          await page.waitForTimeout(700);
          const at = `${where}, ${shape}, ${hasMark ? 'with' : 'without'} the mark`;
          const added = await addedToPainting(page, shape, name.includes('-') ? 2 : 1, painting);
          if (out) console.error(at, JSON.stringify(added));
          expect(added?.isShape === true, `${at}: the card has another shape`);
          expect(!!added && added.credit.every((ink) => ink > 300), `${at}: a credit line is gone`);
          expect(!!added && (hasMark ? added.mark > 200 : added.mark < 20), `${at}: the mark is wrong`);
          if (person.apiHandle) expect(!!added && added.handleStart > 50, `${at}: the long handle is not on the card`);
          expect(added?.sides === 0, `${at}: a word leaves the picture`);
          await judgeLayout(page, at);
          if (!hasMark || !out) continue;
          await picture(page, `winter-${name}-${theme}-${shape}`);
          const card = await page
            .locator(`${WINDOW} .oc-share__view`)
            .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL('image/png'));
          await writeFile(
            join(out, `card-${name}-${theme}-${shape}.png`),
            Buffer.from(card.split(',')[1] ?? '', 'base64'),
          );
        }
      }
      await page.close();
    }
    if (name === 'specialist') {
      const page = await openProfile(context, person, 'overclock-dark', { poster: 'cover' });
      if (await openWindow(page, 'a saved choice'))
        expect((await chosenPoster(page)) === 'Cover', `a saved choice: starts with ${await chosenPoster(page)}`);
    }
    await close();
  }
}

/** Colours of the drawn face. A card may not change or cover them. */
const FACE = { 'left eye': [20, 220, 120], 'right eye': [30, 120, 255], mouth: [255, 235, 40] } as const;

/** A drawn portrait of this size, as Codeforces would send it. */
async function drawnPortrait(context: BrowserContext, width: number, height: number): Promise<Buffer> {
  const page = await context.newPage();
  const address = await page.evaluate(
    ([w, h, { 'left eye': left, 'right eye': right, mouth }]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d');
      if (!g) return '';
      const u = Math.min(w, h);
      g.fillStyle = 'rgb(176 65 126)';
      g.fillRect(0, 0, w, h);
      for (const [color, x, y, rx, ry] of [
        ['rgb(224 138 44)', 0, 0.62, 0.42, 0.3],
        ['rgb(32 20 28)', 0, -0.12, 0.2, 0.2],
        ['rgb(201 128 88)', 0, 0, 0.17, 0.23],
        [`rgb(${left.join(' ')})`, -0.07, -0.04, 0.035, 0.035],
        [`rgb(${right.join(' ')})`, 0.07, -0.04, 0.035, 0.035],
        [`rgb(${mouth.join(' ')})`, 0, 0.1, 0.07, 0.025],
      ] as const) {
        g.fillStyle = color;
        g.beginPath();
        g.ellipse(w / 2 + x * u, h * 0.42 + y * u, rx * u, ry * u, 0, 0, 7);
        g.fill();
      }
      return canvas.toDataURL('image/png');
    },
    [width, height, FACE] as const,
  );
  await page.close();
  return Buffer.from(address.slice(address.indexOf(',') + 1), 'base64');
}

/** The parts of the drawn face that a picture shows in their own colour: the card of the window, or a PNG. */
async function facePartsOn(page: Page, png?: string): Promise<string[]> {
  return page.evaluate(
    async ([selector, face, data]) => {
      let canvas = document.querySelector<HTMLCanvasElement>(selector);
      if (data) {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d')?.drawImage(image, 0, 0);
      }
      const pixels = canvas?.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
      return Object.entries(face)
        .filter(([, color]) => {
          let count = 0;
          for (let at = 0; at < pixels.length; at += 4)
            if (color.every((value, channel) => Math.abs(value - (pixels[at + channel] ?? 0)) < 9)) count++;
          return count > 40;
        })
        .map(([name]) => name);
    },
    [`${WINDOW} .oc-share__view`, FACE, png ?? ''] as const,
  );
}

const copiedPng = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bytes = new Uint8Array((await (await item?.getType('image/png'))?.arrayBuffer()) ?? []);
    let text = '';
    for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
    return btoa(text);
  });

const sees = (locator: Locator, timeout = 10_000): Promise<boolean> =>
  locator.waitFor({ timeout }).then(
    () => true,
    () => false,
  );

const PHOTOS = [
  { name: 'square', size: [300, 300], shows: true },
  { name: 'upright', size: [200, 300], shows: true },
  { name: 'wide', size: [300, 180], shows: true },
  { name: 'small', size: [180, 180], shows: true },
  { name: 'tiny', size: [96, 96], shows: false },
  { name: 'missing', size: null, shows: false },
  { name: 'none', size: null, shows: false },
] as const;

/**
 * The photo of Codeforces: on by itself with the whole face free, off with the reason when it is tiny, and never asked
 * for with cookies. Taking it off lasts, and Copy, Save and a refused Copy work with it.
 */
async function photo(): Promise<void> {
  for (const { name, size, shows } of PHOTOS) {
    const where = `${name} photo`;
    const { context, close } = await launch(SPECIALIST, name === 'none' ? undefined : PHOTO_URL);
    const body = size && (await drawnPortrait(context, size[0], size[1]));
    const cookies: boolean[] = [];
    await context.route(
      (url) => url.href.endsWith(PHOTO_URL.replace('https://', '')),
      async (route) => {
        cookies.push('cookie' in (await route.request().allHeaders()));
        await (body ? route.fulfill({ body, contentType: 'image/png' }) : route.fulfill({ status: 503 }));
      },
    );
    let page = await openProfile(context, SPECIALIST, 'overclock-dark', { poster: 'stadium' });
    if (await openWindow(page, where)) {
      const button = (label: string) => page.getByRole('button', { name: label, exact: true });
      expect(
        await sees(button(shows ? 'Remove photo' : size ? 'Add my photo' : 'Add a photo')),
        `${where}: wrong button`,
      );
      expect(cookies.length === (name === 'none' ? 0 : 1), `${where}: asked for ${String(cookies.length)} times`);
      expect(!cookies.includes(true), `${where}: asked for with cookies`);
      const isTold = await sees(page.getByText(/^Your Codeforces photo did not load/), 1000);
      const isHinted = await page.getByText(/^This photo is small\./).isVisible();
      expect(
        isHinted === (name === 'small'),
        `${where}: the hint about a small photo is ${isHinted ? 'there' : 'missing'}`,
      );
      expect(isTold === (name === 'missing'), `${where}: the message about a photo that did not load is wrong`);
      await page.waitForTimeout(1000);
      await judgeLayout(page, where);
      for (const poster of ['Stadium', 'The climb', 'Cover']) {
        await button(poster).click();
        await page.waitForTimeout(1200);
        const face = await facePartsOn(page);
        expect(face.length === (shows ? 3 : 0), `${where}, ${poster}: the card shows ${face.join(', ') || 'no face'}`);
        await picture(page, `photo-${name}-${poster.toLowerCase().replace(' ', '-')}`);
      }
      await button('Stadium').click();
      for (const shape of ['Wide', 'Post']) {
        await button(shape).click();
        await page.waitForTimeout(1200);
        await judgeLayout(page, `${where}, ${shape}`);
        if (shape === 'Wide') await picture(page, `photo-${name}-shape-wide`);
      }
      if (name === 'square') page = await usePhoto(context, page, where);
      if (name === 'tiny') {
        await page.getByRole('button', { name: /^What is on it/ }).click();
        expect(await sees(page.getByText('Your Codeforces photo is very small')), `${where}: no reason is given`);
        await picture(page, 'photo-tiny-reason');
      }
    }
    await close();
  }
}

/** Copy, Save, a Copy that the browser refuses, and a photo that stays off after a new load of the page. */
async function usePhoto(context: BrowserContext, page: Page, where: string): Promise<Page> {
  const button = (on: Page, label: string) => on.getByRole('button', { name: label, exact: true });
  await button(page, 'Copy picture').click();
  await page.getByText(/^Copied\./).waitFor({ timeout: DRAWN_WITHIN_MS });
  const png = await copiedPng(page);
  const header = Buffer.from(png, 'base64');
  const side = [header.readUInt32BE(16), header.readUInt32BE(20)].join('x');
  expect(header.toString('latin1', 1, 4) === 'PNG' && side === '2160x2700', `${where}: Copy gives ${side}`);
  expect((await facePartsOn(page, png)).length === 3, `${where}: the copied picture has no face`);
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: DRAWN_WITHIN_MS }),
    button(page, 'Save picture').click(),
  ]);
  const saved = await readFile(await download.path());
  expect((await facePartsOn(page, saved.toString('base64'))).length === 3, `${where}: the saved picture has no face`);

  const session = await context.newCDPSession(page);
  await session.send('Browser.setPermission', {
    permission: { name: 'clipboard-write' },
    setting: 'denied',
    origin: new URL(page.url()).origin,
  });
  await page.waitForTimeout(2500);
  await button(page, 'Copy picture').click();
  expect(
    await sees(page.getByText('Copying did not work. Save the picture instead.')),
    `${where}: a refused Copy is silent`,
  );
  await picture(page, 'photo-copy-refused');

  await button(page, 'Remove photo').click();
  await page.waitForTimeout(1200);
  expect((await facePartsOn(page)).length === 0, `${where}: Remove leaves the face on the card`);
  await page.close();
  const next = await openProfile(context, SPECIALIST, 'overclock-dark', 'kept');
  if (await openWindow(next, `${where}, again`)) {
    expect(await sees(button(next, 'Add my photo')), `${where}: it is on again after a new load`);
    await next.waitForTimeout(1200);
    expect((await facePartsOn(next)).length === 0, `${where}: the face is back after a new load`);
  }
  return next;
}

async function sizes(): Promise<void> {
  const { context, close } = await launch(SPECIALIST);
  const page = await openProfile(context, SPECIALIST, 'overclock-dark');
  if (await openWindow(page, 'sizes'))
    for (const [width, height] of [
      [1920, 1080],
      [1536, 730],
      [1280, 720],
      [1280, 586],
      [1024, 500],
      [390, 844],
      [320, 568],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      await judgeLayout(page, `${String(width)}x${String(height)}`);
      await picture(page, `size-${String(width)}x${String(height)}`);
    }
  await close();

  // The longest title on a phone that lies on its side.
  const longest = await launch(PEOPLE['longest texts'] ?? SPECIALIST);
  const wide = await openProfile(longest.context, PEOPLE['longest texts'] ?? SPECIALIST, 'overclock-dark');
  if (await openWindow(wide, 'International Grandmaster')) {
    await wide.setViewportSize({ width: 844, height: 390 });
    await wide.waitForTimeout(400);
    await judgeLayout(wide, 'International Grandmaster, 844x390');
    await picture(wide, 'size-844x390-international-grandmaster');
  }
  await longest.close();
}

/** Read from the picture: no layer paints into the room of a scrollbar, and no size in the page tells that. */
async function edge(): Promise<void> {
  const { context, close } = await launch(SPECIALIST);
  for (const theme of ['overclock-dark', 'overclock-light', 'classic']) {
    const page = await openProfile(context, SPECIALIST, theme);
    await page.setViewportSize({ width: 1536, height: 730 });
    if (await openWindow(page, `${theme}, edge`)) {
      await page.waitForTimeout(400);
      const { width, height, data } = PNG.sync.read(await page.screenshot());
      const colorAt = (x: number, y: number): number[] => {
        const at = (y * width + x) * 4;
        return [...data.subarray(at, at + 3)];
      };
      const rows = [10, height / 2, height - 10];
      const steps = rows.map((y) => {
        const inside = colorAt(width - 20, y);
        return Math.max(...colorAt(width - 2, y).map((value, channel) => Math.abs(value - (inside[channel] ?? 0))));
      });
      expect(
        steps.every((step) => step < 6),
        `${theme}: a strip at the right edge differs by ${steps.join(', ')} from the shade beside it`,
      );
      await picture(page, `edge-${theme}`);
    }
    await page.close();
  }
  await close();
}

async function people(): Promise<void> {
  for (const [name, person] of Object.entries(PEOPLE)) {
    const { context, close } = await launch(person);
    const page = await openProfile(context, person, 'overclock-dark');
    if (await openWindow(page, name)) {
      await judgeLayout(page, name);
      await picture(page, `person-${name.replaceAll(' ', '-')}`);
    }
    await close();
  }
}

type HistoryAnswer = 'refused' | 'never' | 'without the contest' | 'late' | 'broken';
/** The history comes this long after the press on Share. */
const LATE_MS = 4000;
/** A person waits for the window, whatever Codeforces does. The goal is 200 ms; the rest is for a busy machine. */
const STANDS_WITHIN_MS = 1000;

/** Where every control of the window stands, except The climb, which may go. */
const placesOfAll = (page: Page): Promise<string> =>
  page.evaluate((selector) => {
    const controls = document.querySelectorAll(`${selector} :is(button, textarea, .oc-share__view)`);
    return [...controls]
      .filter((node) => node.checkVisibility({ visibilityProperty: true }))
      .filter((node) => !node.closest('[popover]') && node.textContent !== 'The climb')
      .map((node) => {
        const { left, top, width, height } = node.getBoundingClientRect();
        return [left, top, width, height].map(Math.round).join(' ');
      })
      .join('; ');
  }, WINDOW);

const postersIn = (page: Page) =>
  page.evaluate(
    (selector) =>
      [...document.querySelectorAll<HTMLButtonElement>(`${selector} .oc-share__posters button`)]
        .filter((button) => button.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
        .map((button) => `${button.textContent}${button.disabled ? ' waits' : ''}`)
        .join(', '),
    WINDOW,
  );

/** Codeforces is slow or refuses just when new ratings come out. The window stands at once and nothing in it moves. */
async function history(): Promise<void> {
  const waits = 'Winter Night, Stadium, Cover, The climb waits';
  const without = 'Winter Night, Stadium, Cover';
  // An answer without delay comes before or after the short wait of the window, so there both openings are right.
  const waysOfHistory: readonly (readonly [HistoryAnswer, readonly string[], string])[] = [
    ['refused', [waits], without],
    ['never', [waits], waits],
    ['without the contest', [without, waits], without],
    ['late', [waits], 'Winter Night, Stadium, Cover, The climb'],
    ['broken', [without, waits], without],
  ];
  for (const [how, atFirst, atLast] of waysOfHistory)
    for (const [theme, width, height] of [
      ['overclock-dark', 1280, 720],
      ['overclock-light', 390, 844],
      ...(how === 'late' || how === 'refused'
        ? ([
            ['overclock-light', 1280, 720],
            ['overclock-dark', 390, 844],
          ] as const)
        : []),
    ] as const) {
      const where = `history ${how}, ${theme}, ${String(width)}`;
      const { context, close } = await launch(SPECIALIST);
      const step = { contestId: 1, handle, rank: 214, oldRating: 0, newRating: SPECIALIST.was };
      const earlier = { ...step, contestName: 'Example Round 1', ratingUpdateTimeSeconds: CONTEST_AT - 86_400 };
      const last = { ...step, contestName: SPECIALIST.contest, ratingUpdateTimeSeconds: CONTEST_AT };
      let sharePressed = (): void => undefined;
      const pressed = new Promise<void>((resolve) => {
        sharePressed = resolve;
      });
      let asked = 0;
      await context.route(
        (url) => url.pathname === '/api/user.rating',
        async (route) => {
          asked++;
          const all = (...result: object[]) => route.fulfill({ json: { status: 'OK', result } });
          if (how === 'refused') return route.fulfill({ status: 503, body: '' });
          if (how === 'without the contest') return all(earlier);
          // Without the numbers The climb has nothing to draw with, so it throws.
          if (how === 'broken') return all({ ...earlier, newRating: undefined }, { ...last, newRating: undefined });
          await pressed;
          if (how === 'never') return;
          await new Promise((resolve) => setTimeout(resolve, LATE_MS));
          await all(earlier, { ...last, newRating: SPECIALIST.now }).catch(() => undefined);
        },
      );
      const page = await openProfile(context, SPECIALIST, theme);
      await page.setViewportSize({ width, height });
      if (await openWindow(page, where)) {
        sharePressed();
        const ms = await page.evaluate(() => (globalThis as unknown as { shareStoodAfter?: number }).shareStoodAfter);
        console.error(`${where}: the window stood after ${String(Math.round(ms ?? -1))} ms`);
        expect(ms !== undefined && ms <= STANDS_WITHIN_MS, `${where}: the window stood after ${String(ms)} ms`);
        const first = await postersIn(page);
        expect(atFirst.includes(first), `${where}: the window opens with ${first}`);
        await judgeLayout(page, where);
        const name = `history-${how.replaceAll(' ', '-')}-${theme}-${String(width)}`;
        await picture(page, `${name}-1-open`);
        await page.getByRole('button', { name: 'Cover', exact: true }).click();
        await page.getByRole('button', { name: 'Copy picture', exact: true }).click();
        await page.getByText(/^Copied\./).waitFor({ timeout: DRAWN_WITHIN_MS });
        // The word on the button goes back after 2 s.
        await page.waitForTimeout(2300);
        const before = await placesOfAll(page);
        const text = await page.getByRole('textbox', { name: 'Text to go with it' }).inputValue();
        const came = await page
          .waitForFunction(
            ([selector, isWaiting]) => !!document.querySelector(`${selector} .is-coming`) === isWaiting,
            [WINDOW, how === 'never'] as const,
            { timeout: DRAWN_WITHIN_MS * 2 },
          )
          .then(
            () => true,
            () => false,
          );
        expect(came, `${where}: The climb waits for ever`);
        await allDrawn(page, where);
        await page.waitForTimeout(400);
        const end = await postersIn(page);
        expect(end === atLast, `${where}: in the end the window offers ${end}`);
        const chosen = await page.locator(`${WINDOW} .oc-share__posters [aria-pressed=true]`).allTextContents();
        expect(chosen.join() === 'Cover', `${where}: the chosen poster is ${chosen.join(', ')}`);
        const isSameText = text === (await page.getByRole('textbox', { name: 'Text to go with it' }).inputValue());
        expect(isSameText, `${where}: the text changed after Copy`);
        const isStill = before === (await placesOfAll(page));
        expect(isStill, `${where}: a control moved when the wait was over`);
        await picture(page, `${name}-2-end`);
      }
      expect(asked > 0, `${where}: nothing asked for the history, so this proves nothing`);
      await close();
    }
}

async function themes(): Promise<void> {
  const { context, close } = await launch(SPECIALIST);
  for (const { id } of PALETTE_THEMES) {
    const page = await openProfile(context, SPECIALIST, id);
    if (await openWindow(page, id)) {
      await judgeLayout(page, id);
      await picture(page, `theme-${id}`);
    }
    await page.close();
  }
  await close();
}

for (const [name, run] of Object.entries({ use, winter, photo, sizes, edge, people, history, themes })) {
  if (parts && !parts.includes(name)) continue;
  await run().catch((error: unknown) => faults.push(`${name}: ${String(error)}`));
  for (const lab of openLabs.splice(0)) await lab.close();
  console.error(`${name} done, ${String(faults.length)} faults so far`);
}
for (const fault of faults) console.error(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
