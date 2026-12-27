import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { BrowserContext, Page, Worker } from 'playwright';

import { ASK } from '../../src/telemetry/texts';
import { gotoLabPage, type LabBrowser, launchLab } from './browser';
import { labOrigin } from './paths';

const STEPS = ['look', 'practice', 'counts', 'ready'] as const;
const WIDTHS = [390, 640, 768, 1020, 1024, 1280, 1440, 1672];
const SCHEMES = ['light', 'dark'] as const;
/** Tabs, address bar, bookmarks bar and the task bar of Windows, which Windows enlarges with everything else. */
const BARS = 168;
const SCREENS = [
  ...[
    [1920, 1080],
    [1440, 900],
    [1366, 768],
    [1280, 720],
  ].flatMap(([width = 0, height = 0]) => [100, 125, 150].map((zoom) => [width, height, zoom] as const)),
  [1024, 600, 100],
  [390, 844, 100],
  [360, 640, 100],
] as const;
/** Every step fits without scrolling in this window: a laptop of 1366 by 768 with the bars of Chrome. */
const FITS = { width: 1366, height: 650 };
/** What a longer language and a person with weak eyes make of the words. */
const WORDS = ['as they are', '60% longer', 'a third larger'] as const;
/** Long enough for a tab that would open by itself to be there. */
const NO_TAB_MS = 3000;

interface Check {
  readonly name: string;
  readonly ok: boolean;
  readonly detail?: unknown;
}

interface WorkerScope {
  chrome: {
    runtime: { reload(): void };
    storage: Record<
      'sync' | 'local',
      { get(key: string): Promise<Record<string, Record<string, unknown> | undefined>> }
    >;
  };
}

const isWelcomePage = (page: Page): boolean => page.url().endsWith('/welcome.html');
const workerOf = async (context: BrowserContext): Promise<Worker> =>
  context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));

const readStored = async (
  context: BrowserContext,
  area: 'sync' | 'local',
  key: string,
): Promise<Record<string, unknown> | null> =>
  (await workerOf(context)).evaluate(
    async ([from, name]) => {
      const { chrome } = globalThis as unknown as WorkerScope;
      return (await chrome.storage[from].get(name))[name] ?? null;
    },
    [area, key] as const,
  );

/** Installs the build in a fresh profile and gives the page that opens by itself. */
async function install(build: string): Promise<{ lab: LabBrowser; page: Page }> {
  const lab = await launchLab({
    build,
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
    firstRun: true,
    welcomePage: true,
  });
  const { context } = lab;
  const page =
    context.pages().find(isWelcomePage) ?? (await context.waitForEvent('page', { predicate: isWelcomePage }));
  await page.locator('.step:not([hidden])').waitFor();
  return { lab, page };
}

/** Runs in the page: texts below 4.5:1 outside the picture, sideways scroll, a cut report and a frame in another colour. */
function readLayout(): {
  low: string[];
  texts: number;
  sideways: number;
  isCut: boolean;
  isTwoColoured: boolean;
} {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!canvas) throw new Error('no canvas');
  const low: string[] = [];
  let texts = 0;
  for (const node of document.querySelectorAll<HTMLElement>('body *')) {
    const hasText = [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim());
    if (!hasText || node.closest('.pg, svg, script') || node.getClientRects().length === 0) continue;
    const layers: string[] = [];
    for (let at: Element | null = node; at; at = at.parentElement) layers.unshift(getComputedStyle(at).backgroundColor);
    const lights = [layers, [...layers, getComputedStyle(node).color]].map((fills) => {
      canvas.clearRect(0, 0, 1, 1);
      for (const fill of fills) {
        canvas.fillStyle = fill;
        canvas.fillRect(0, 0, 1, 1);
      }
      const [r = 0, g = 0, b = 0] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => {
        const part = value / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });
    const ratio = (Math.max(...lights) + 0.05) / (Math.min(...lights) + 0.05);
    texts++;
    if (ratio < 4.5) low.push(`${node.tagName}.${node.className} ${ratio.toFixed(2)}`);
  }
  return {
    low,
    texts,
    sideways: document.documentElement.scrollWidth - innerWidth,
    isTwoColoured: [...document.querySelectorAll('.on-counts .pv')].some((frame) => {
      const report = frame.querySelector('.rep');
      return report && getComputedStyle(report).backgroundColor !== getComputedStyle(frame).backgroundColor;
    }),
    isCut: [...document.querySelectorAll('.rep dl > div')].some(
      (row) =>
        row.getBoundingClientRect().bottom > (document.querySelector('.pv')?.getBoundingClientRect().bottom ?? 0),
    ),
  };
}

/** Runs in the page: where the buttons of the foot are, and whether something is out of sight without a word about it. */
function readFoot(words: (typeof WORDS)[number]): {
  hidden: string[];
  next: string;
  isStrongest: boolean;
  isEqualToSkip: boolean;
  over: number;
  saysMore: boolean;
  isTextCovered: boolean;
  isMoreOverChoices: boolean;
} {
  const buttons = [...document.querySelectorAll<HTMLElement>('.foot button:not(.below)')];
  const texts = [...buttons, ...document.querySelectorAll<HTMLElement>('.step:not([hidden]) :is(h1, p, b, small, dd)')];
  for (const node of texts.filter((each) => each.childElementCount === 0 && each.textContent)) {
    if (words === '60% longer')
      node.textContent += ` ${node.textContent.slice(0, Math.ceil(node.textContent.length * 0.6))}`;
    if (words === 'a third larger')
      node.style.fontSize = `${String(parseFloat(getComputedStyle(node).fontSize) * 1.33)}px`;
  }
  const hidden = buttons.filter((button) => {
    if (button.hidden) return false;
    const { left, right, top, bottom } = button.getBoundingClientRect();
    const isInside = left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight;
    const isCut = button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1;
    // Points on the edges, past the round corners: nothing may lie over any part of the button.
    const isOnTop = [left + 16, (left + right) / 2, right - 16].every((x) =>
      [top + 3, (top + bottom) / 2, bottom - 3].every((y) => button.contains(document.elementFromPoint(x, y))),
    );
    return !isInside || isCut || !isOnTop;
  });
  const go = document.querySelector<HTMLElement>('#go');
  const skip = document.querySelector<HTMLElement>('#skip');
  const scroller = document.querySelector('#scroll');
  if (!go || !skip) throw new Error('the page has no Next or no Skip');
  const { right, bottom, height, width } = go.getBoundingClientRect();
  const fills = [...document.querySelectorAll('button')].map((button) => getComputedStyle(button).backgroundColor);
  const over = scroller
    ? scroller.scrollHeight - scroller.clientHeight
    : document.documentElement.scrollHeight - innerHeight;
  return {
    hidden: hidden.map(({ id }) => id),
    next: [innerWidth - right, innerHeight - bottom].map(Math.round).join(' '),
    isStrongest: fills.filter((fill) => fill === getComputedStyle(go).backgroundColor).length === 1,
    isEqualToSkip: skip.getBoundingClientRect().height === height && skip.getBoundingClientRect().width >= width * 0.8,
    over,
    isTextCovered:
      (document.querySelector('.yn')?.getBoundingClientRect().top ?? 0) <
      (document.querySelector('.facts')?.getBoundingClientRect().bottom ?? 0),
    isMoreOverChoices:
      (document.querySelector('#below:not([hidden])')?.getBoundingClientRect().top ?? Infinity) <
      (scroller?.getBoundingClientRect().bottom ?? 0),
    saysMore: document.querySelector('#below:not([hidden])') !== null,
  };
}

/**
 * Installs the build as a new person does and walks through the page that opens. The question of Chrome for the
 * notification permission is left out: no script can answer it (src/entrypoints/welcome/page.test.ts).
 */
export async function checkWelcomePage({
  build,
  out,
}: {
  build: string;
  out: string;
}): Promise<{ ok: boolean; checks: Check[] }> {
  mkdirSync(out, { recursive: true });
  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail?: unknown): void => {
    checks.push({ name, ok, ...(ok ? {} : { detail }) });
  };
  await walkThrough(build, check);
  await skipAtOnce(build, check);
  await skipAfterTheQuestion(build, check);
  await lookAtEverySize(build, out, check);
  await findNextOnEveryScreen(build, out, check);
  return { ok: checks.every(({ ok }) => ok), checks };
}

type Report = (name: string, ok: boolean, detail?: unknown) => void;

async function walkThrough(build: string, check: Report): Promise<void> {
  const { lab, page } = await install(build);
  const { context } = lab;
  try {
    const errors: string[] = [];
    const requests: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => requests.push(request.url()));
    await page.reload();
    await page.locator('.step:not([hidden])').waitFor();
    check('the install opens the page once', context.pages().filter(isWelcomePage).length === 1);
    check('nothing is saved before a choice', (await readStored(context, 'sync', 'settings')) === null);

    const site = await context.newPage();
    await gotoLabPage(site, new URL('/problemset', labOrigin()));
    await page.bringToFront();
    await page.locator('[name="look"][value="classic"]').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    check('the arrow keys choose Dark', (await page.locator('#read').textContent())?.startsWith('Dark') ?? false);
    const follows = await site
      .waitForFunction(() => document.documentElement.dataset.ocTheme === 'overclock-dark', undefined, {
        timeout: 5000,
      })
      .then(() => true)
      .catch(() => false);
    check('an open Codeforces page follows the look', follows);

    await page.keyboard.press('Enter');
    const heading = await page.evaluate(() => document.activeElement?.id);
    check('Enter goes on and the focus moves to the heading of the step', heading === 'h-practice', heading);
    await page.locator('[name="hideTags"][value="true"]').check({ force: true });
    await page.locator('[name="ratingDisplay"][value="hidden"]').check({ force: true });
    await page.locator('[name="problemLayout"][value="desk"]').check({ force: true });
    check('the preview shows Desk', await page.locator('.pb.desk').isVisible());
    await page.locator('[data-switch="problemRowColours"]').click();
    const isPlain = (await page.locator('.rowcol').count()) === 0 && (await page.locator('.tb').isVisible());
    check('the preview drops the row colours', isPlain);

    await page.locator('#go').click();
    const looks = await page.locator('[data-answer]').evaluateAll((buttons) =>
      buttons.map((button) => {
        const { color, backgroundColor, boxShadow, fontWeight } = getComputedStyle(button);
        const { width, height } = button.getBoundingClientRect();
        return [color, backgroundColor, boxShadow, fontWeight, width, height].join(' ');
      }),
    );
    check('No and Yes look the same', looks.length === 2 && looks[0] === looks[1], looks);
    await page.locator('[data-answer="off"]').click();
    await page.goBack();
    check('Back of the browser goes one step back', await page.locator('#h-practice').isVisible());
    await page.goForward();
    await page.locator('#go').click();
    await page.keyboard.press('s');
    check('S shows the submit box', (await page.locator('#read').textContent())?.startsWith('Submit') ?? false);
    await page.keyboard.press('ControlOrMeta+k');
    check('Ctrl K shows the search', await page.locator('.pal').isVisible());

    const outside = requests.filter((url) => !url.startsWith('chrome-extension:') && !url.startsWith('data:'));
    check('the page asks no site for anything', outside.length === 0, outside);
    const leaves = page.waitForRequest((request) => request.url() === 'https://codeforces.com/', { timeout: 5000 });
    await page.locator('#go').click();
    const isLeaving = await leaves.then(() => true).catch(() => false);
    check('"Open Codeforces" goes to Codeforces', isLeaving);
    check('no script error', errors.length === 0, errors);

    const saved = await readStored(context, 'sync', 'settings');
    const expected = {
      theme: 'overclock-dark',
      hideTags: true,
      ratingDisplay: 'hidden',
      problemLayout: 'desk',
      problemRowColours: false,
      usageCounts: 'off',
    };
    const wrong = Object.entries(expected).filter(([key, value]) => saved?.[key] !== value);
    check('every choice is saved', saved !== null && wrong.length === 0, saved);

    const tabs = context.pages().length;
    await (
      await workerOf(context)
    ).evaluate(() => {
      (globalThis as unknown as WorkerScope).chrome.runtime.reload();
    });
    await site.waitForTimeout(NO_TAB_MS);
    check('a reload of the build opens no page', !context.pages().some(isWelcomePage), tabs);
  } finally {
    await lab.close();
  }
}

async function skipAtOnce(build: string, check: Report): Promise<void> {
  const { lab, page } = await install(build);
  const { context } = lab;
  try {
    const leaves = page.waitForRequest((request) => request.url() === 'https://codeforces.com/', { timeout: 5000 });
    await page.getByRole('button', { name: 'Start with defaults' }).click();
    const isLeaving = await leaves.then(() => true).catch(() => false);
    check('one press on "Start with defaults" goes to Codeforces', isLeaving);
    await page.waitForTimeout(500);
    const saved = await readStored(context, 'sync', 'settings');
    check('Skip at once saves nothing', saved === null, saved);
    const days = (await readStored(context, 'local', 'telemetry'))?.noticeDays ?? [];
    check('Skip at once leaves the question to Codeforces', Array.isArray(days) && days.length === 0, days);

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${new URL((await workerOf(context)).url()).host}/popup.html`);
    await popup.waitForFunction(() => !document.documentElement.classList.contains('oc-popup-loading'));
    const shown = await popup.evaluate(() => ({
      theme: document.querySelector('#appearance [aria-pressed="true"]')?.textContent,
      ratings: document.querySelector('#practice [aria-pressed="true"]')?.textContent,
      hidesTags: [...document.querySelectorAll('#practice .oc-settings__row')]
        .find((row) => row.textContent.includes('Hide problem tags'))
        ?.querySelector('input')?.checked,
    }));
    const site = await context.newPage();
    await gotoLabPage(site, new URL('/', labOrigin()));
    const card = site.getByRole('button', { name: ASK.yes });
    const isAsked = await card
      .waitFor({ timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    check('after Skip Codeforces asks the question, still without an answer', isAsked && saved === null);
    const isDefault = shown.theme === 'Classic' && shown.ratings === 'Shown' && shown.hidesTags === false;
    check('after Skip the settings window shows Classic, ratings Shown and no tags hidden', isDefault, shown);
  } finally {
    await lab.close();
  }
}

async function skipAfterTheQuestion(build: string, check: Report): Promise<void> {
  const { lab, page } = await install(build);
  const { context } = lab;
  try {
    await page.locator('[name="look"][value="overclock-light"]').check({ force: true });
    await page.locator('[data-go="counts"]').click();
    await page.locator('#skip').click();
    await page.waitForTimeout(500);
    const saved = await readStored(context, 'sync', 'settings');
    const isRight = saved?.theme === 'overclock-light' && saved.usageCounts === 'unset';
    check('Skip keeps the clicked look and gives no answer', isRight, saved);
    const days = (await readStored(context, 'local', 'telemetry'))?.noticeDays ?? [];
    check('Skip after the question is one of the 3 times', Array.isArray(days) && days.length === 1, days);
  } finally {
    await lab.close();
  }
}

async function lookAtEverySize(build: string, out: string, check: Report): Promise<void> {
  const { lab, page } = await install(build);
  try {
    const low = new Set<string>();
    let texts = 0;
    for (const colorScheme of SCHEMES) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      for (const look of ['classic', `overclock-${colorScheme}`]) {
        await page.locator('[data-go="look"]').evaluate((button: HTMLElement) => {
          button.click();
        });
        await page.locator(`[name="look"][value="${look}"]`).check({ force: true });
        for (const [i, step] of STEPS.entries()) {
          await page.locator(`[data-go="${step}"]`).evaluate((button: HTMLElement) => {
            button.click();
          });
          for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: width === 1280 ? 720 : 900 });
            const layout = await page.evaluate(readLayout);
            texts += layout.texts;
            for (const text of layout.low) low.add(`${step} ${colorScheme}: ${text}`);
            if (layout.sideways > 0 || layout.isCut || layout.isTwoColoured)
              check(`${step} fits ${String(width)} px`, false, layout);
            if (width !== 390 && width !== 1440) continue;
            const name = `${String(i + 1)}-${step}-${look === 'classic' ? 'classic' : 'theme'}-${colorScheme}-${String(width)}.png`;
            await page.screenshot({ path: join(out, name), fullPage: width === 390 });
          }
        }
      }
    }
    check(`all ${String(texts)} texts have a contrast of 4.5:1`, texts > 0 && low.size === 0, [...low]);
  } finally {
    await lab.close();
  }
}

/** Next is whole, on the screen, at one place and the strongest button, on every step of every screen. */
async function findNextOnEveryScreen(build: string, out: string, check: Report): Promise<void> {
  const { lab, page } = await install(build);
  const goTo = (step: string): Promise<void> =>
    page.locator(`[data-go="${step}"]`).evaluate((button: HTMLElement) => {
      button.click();
    });
  /** The words of the head change nothing, so a step is drawn anew by a visit of another one. */
  const open = async (step: (typeof STEPS)[number]): Promise<void> => {
    await page.reload();
    await page.locator('.step:not([hidden])').waitFor();
    await goTo(step === 'look' ? 'ready' : 'look');
    await goTo(step);
  };
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let seen = 0;
    for (const look of ['classic', 'overclock-dark']) {
      await goTo('look');
      await page.locator(`[name="look"][value="${look}"]`).check({ force: true });
      for (const step of STEPS) {
        await page.setViewportSize(FITS);
        await open(step);
        const { over } = await page.evaluate(readFoot, 'as they are' as const);
        check(`${step} in ${look} fits ${String(FITS.width)} by ${String(FITS.height)}`, over <= 0, over);
      }
    }
    const places = new Map<string, Set<string>>();
    for (const words of WORDS) {
      for (const step of STEPS) {
        await open(step);
        // The first reading changes the words. The page then needs a frame to see its new height.
        await page.evaluate(readFoot, words);
        for (const [screenWidth, screenHeight, zoom] of SCREENS) {
          const width = Math.floor((screenWidth * 100) / zoom);
          const height = Math.floor((screenHeight * 100) / zoom) - BARS;
          await page.setViewportSize({ width, height });
          await page.evaluate(
            () =>
              new Promise((resolve) => {
                requestAnimationFrame(() => setTimeout(resolve, 0));
              }),
          );
          const foot = await page.evaluate(readFoot, 'as they are' as const);
          const name = `${String(screenWidth)}x${String(screenHeight)} at ${String(zoom)}%, words ${words}`;
          seen++;
          const isFine =
            foot.hidden.length === 0 &&
            foot.isStrongest &&
            !foot.isTextCovered &&
            !foot.isMoreOverChoices &&
            (step !== 'look' || foot.isEqualToSkip) &&
            foot.saysMore === foot.over >= 16;
          if (!isFine) check(`the buttons of ${step} are whole on ${name}`, false, foot);
          const known = places.get(name) ?? new Set();
          places.set(name, known.add(foot.next));
          if (words === 'as they are') {
            await page.screenshot({ path: join(out, `screen-${String(screenWidth)}-${String(zoom)}-${step}.png`) });
          }
        }
      }
    }
    const moving = [...places].filter(([, at]) => at.size !== 1).map(([name, at]) => [name, ...at]);
    check('Next stays at one place on every step of a screen', moving.length === 0, moving);
    check(`Next was looked for ${String(seen)} times`, seen === SCREENS.length * STEPS.length * WORDS.length, seen);
  } finally {
    await lab.close();
  }
}
