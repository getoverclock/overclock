/**
 * What an open page does after Overclock was updated (D308). On each page it finds every control of Overclock that a
 * person can see, also in what a press opens, presses it before the update, then again after it. A control passes when
 * it does what it did, or is switched off and a press shows the notice. It fails when it did something before, does
 * nothing now and is not off, when a control marked `data-oc-works-alone` was never pressed with an effect after the
 * update, or when a script error of ours appears. Then: the notice comes by itself in a visible tab
 * and in one that comes back, code, note and a text in a form of Codeforces are there after "Reload", a press on Submit
 * sends nothing, a layer that was open during the update closes, and the notice
 * covers no control that stands still, also at 390 px and in Zen. Exits with an error for each fault.
 *
 * pnpm exec tsx tools/lab/checks/after-update.mts <lab build> [--only <part of a page name, or marks, layers, promotion, cover, texts, time>] [--to <newer lab build>] [--theme <id>] [--out <folder for pictures>]
 */
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page, Request } from 'playwright';

import { saveSettings } from '../bar-style';
import { launchLab, openLabPage } from '../browser';
import { readFixtureIndex, REPO_DIR } from '../paths';
import { STATES } from '../unseen/states.mts';
import { MARK_CASES } from './after-update-marks';

const PAGES = [
  { name: 'home', path: '/' },
  { name: 'problems', path: '/problemset' },
  { name: 'problem', path: '/problemset/problem/4/A' },
  { name: 'problem of a contest', path: '/contest/2294/problem/A' },
  { name: 'contest', path: '/contest/2294' },
  { name: 'contests', path: '/contests' },
  { name: 'standings', path: '/contest/2294/standings' },
  { name: 'submissions', path: '/contest/2294/my' },
  { name: 'profile', path: '/profile/tourist' },
  { name: 'post', path: '/blog/entry/159570' },
  { name: 'rating', path: '/ratings' },
] as const;
const SCRIPT = readFileSync(new URL('./after-update.js', import.meta.url), 'utf8');
/** A press can wait for storage or for an answer before anything changes. */
const PRESS_MS = 450;

interface Aim {
  readonly gone?: true;
  readonly x: number;
  readonly y: number;
  readonly isHit: boolean;
  readonly isLink: boolean;
  readonly isWriting: boolean;
  readonly isOff: boolean;
  /** The name in the nearest `data-oc-works-alone`. */
  readonly mark: string | null;
  readonly isReadOnly: boolean;
}
interface Pressed {
  readonly aim: Aim;
  readonly effect: readonly string[];
  readonly opened: readonly string[];
  readonly hasNotice: boolean;
}

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    only: { type: 'string', default: '' },
    theme: { type: 'string', default: 'overclock-dark' },
    out: { type: 'string' },
    to: { type: 'string' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { theme, only, out } = options;
if (out) mkdirSync(out, { recursive: true });

const faults: string[] = [];
const judge = (isRight: boolean, words: string): void => {
  if (isRight) return;
  faults.push(words);
  console.log(`FAULT ${words}`);
};

const firstBuild: string = build;

/** An unpacked build loads the open pages again after an update. A build from the store leaves them, and so does this copy. */
const COPY = `${build}-from-store`;
const COPY_DIR = join(REPO_DIR, '.output', 'lab', COPY);
function putBuildInFolder(name: string): void {
  rmSync(COPY_DIR, { recursive: true, force: true });
  cpSync(join(REPO_DIR, '.output', 'lab', name), COPY_DIR, { recursive: true });
  const manifestFile = join(COPY_DIR, 'chrome-mv3-dev', 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as object;
  writeFileSync(manifestFile, JSON.stringify({ ...manifest, update_url: 'https://store.lab.invalid/' }));
}
let extensionId = '';

/** The one place that knows how to update: the new files into the same folder, then the reload of chrome://extensions. */
async function updateExtension(context: BrowserContext): Promise<void> {
  const worker = context.serviceWorkers().find((one) => one.url().startsWith('chrome-extension:'));
  if (worker) extensionId = new URL(worker.url()).host;
  if (!extensionId) throw new Error('Overclock has no service worker');
  putBuildInFolder(options.to ?? firstBuild);
  const extensions = await context.newPage();
  await extensions.goto('chrome://extensions/');
  await extensions.evaluate(async (ours) => {
    const { developerPrivate } = (
      globalThis as unknown as {
        chrome: {
          developerPrivate: {
            updateProfileConfiguration(change: object): Promise<void>;
            reload(id: string, options: object): Promise<void>;
          };
        };
      }
    ).chrome;
    await developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
    await developerPrivate.reload(ours, { failQuietly: false, populateErrorForUnpacked: true });
  }, extensionId);
  await extensions.close();
}

/** Every name that the source gives a control as working without the extension. A mark is a claim until it is pressed. */
const claimed = new Set(
  readdirSync(join(REPO_DIR, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .flatMap((file) =>
      [...readFileSync(join(REPO_DIR, 'src', file), 'utf8').matchAll(/'data-oc-works-alone'(?:: |, )'([^']+)'/g)].map(
        ([, name = '']) => name,
      ),
    )
    .filter((name) => name !== 'false'),
);
const proven = new Set<string>();
const prove = ({ aim, effect }: Pressed): void => {
  if (aim.mark && !aim.isOff && effect.length > 0) proven.add(aim.mark);
};

const ask = <T,>(page: Page, words: string): Promise<T> => page.evaluate(`window.ocUpdateCheck.${words}`);

async function press(page: Page, name: string): Promise<Pressed | null> {
  const aim = await ask<Aim>(page, `aim(${JSON.stringify(name)})`);
  if (aim.gone || !aim.isHit) return null;
  const before = new Set(await ask<string[]>(page, 'names()'));
  const elsewhere = new Set<string>();
  const onRequest = (request: Request): void => {
    if (request.method() === 'POST') elsewhere.add('sends');
  };
  const onPopup = (tab: Page): void => {
    elsewhere.add('new tab');
    void tab.close();
  };
  page.on('request', onRequest);
  page.on('popup', onPopup);
  await page.mouse.click(aim.x, aim.y);
  await page.waitForTimeout(PRESS_MS);
  page.off('request', onRequest);
  page.off('popup', onPopup);
  if (!(await page.evaluate(() => 'ocUpdateCheck' in window)))
    throw new Error(`"${name}" loaded another page, ${page.url()}`);
  const effect = await ask<string[]>(page, 'effect()');
  const opened = (await ask<string[]>(page, 'names()')).filter((one) => !before.has(one));
  return {
    aim,
    effect: [...effect, ...elsewhere],
    opened,
    hasNotice: await ask<boolean>(page, 'hasNotice()'),
  };
}

/** The script errors of ours from here on. */
function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', ({ message, stack = '' }) => {
    if (/chrome-extension:|context invalidated/i.test(message + stack))
      errors.push(`${message} ${stack.split('\n').slice(1, 4).join(' ')}`.slice(0, 400));
  });
  return errors;
}

async function open(context: BrowserContext, path: string): Promise<{ page: Page; errors: string[] }> {
  const { page } = await openLabPage(context, path, theme);
  const errors = errorsOf(page);
  await page.evaluate(SCRIPT);
  await ask(page, 'learnNoise()');
  return { page, errors };
}

/** Closes what the last press opened. */
const calmDown = async (page: Page): Promise<void> => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
};

/** A new browser each time: a press on Zen or on a width is remembered, and the next page would start with it. */
async function inNewBrowser(act: (context: BrowserContext) => Promise<void>): Promise<void> {
  putBuildInFolder(firstBuild);
  const lab = await launchLab({
    build: COPY,
    viewport: { width: 1440, height: 1000 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    await act(lab.context);
  } finally {
    await lab.close();
  }
}

async function findWhatWorks(context: BrowserContext, path: string): Promise<Map<string, readonly string[]>> {
  const works = new Map<string, readonly string[]>();
  const first = await open(context, path);
  const names = await ask<string[]>(first.page, 'names()');
  for (const control of names) {
    const pressed = await press(first.page, control);
    if (pressed?.effect.length) works.set(control, pressed.opened);
    await calmDown(first.page);
  }
  await first.page.close();
  return works;
}

async function judgePage(
  context: BrowserContext,
  { name, path }: (typeof PAGES)[number],
  works: Map<string, readonly string[]>,
): Promise<void> {
  const { page, errors } = await open(context, path);
  await updateExtension(context);
  await page.waitForSelector('.oc-reload-notice', { timeout: 5000 });
  if (out) await page.screenshot({ path: join(out, `${name.replaceAll(' ', '-')}.png`) });
  const count = { works: 0, off: 0 };
  const unseen: string[] = [];
  for (const [control] of works) {
    await ask(page, 'closeNotice()');
    const pressed = await press(page, control);
    if (!pressed) {
      unseen.push(control);
      continue;
    }
    const { aim, effect, opened, hasNotice } = pressed;
    prove(pressed);
    if (aim.isOff) {
      count.off++;
      judge(hasNotice, `${name}: "${control}" is off, and a press does not say why`);
      judge(!aim.isWriting || aim.isReadOnly, `${name}: "${control}" is off, and takes text`);
    } else {
      count.works++;
      judge(
        effect.length > 0 || aim.isWriting,
        `${name}: "${control}" did something before the update and does nothing now`,
      );
    }
    for (const inside of opened) {
      const state = await ask<Aim>(page, `aim(${JSON.stringify(inside)})`);
      if (state.gone || !state.isHit || state.isOff || state.isLink || state.isWriting) continue;
      const answer = await press(page, inside);
      if (answer) prove(answer);
      judge(
        !answer || answer.effect.length > 0,
        `${name}: "${inside}", opened by "${control}", does nothing and is not off`,
      );
    }
    await calmDown(page);
  }
  judge(errors.length === 0, `${name}: script errors ${JSON.stringify([...new Set(errors)])}`);
  judge(works.size > 0, `${name}: no control was found`);
  console.log(`${name}: ${String(works.size)} controls, ${JSON.stringify(count)}`);
  if (unseen.length) console.log(`  not there after the update: ${unseen.join(' | ')}`);
  await page.close();
}

/** From the update to the notice, in a tab in view and in one that comes back into view. */
async function judgeTime(context: BrowserContext): Promise<void> {
  const { page } = await openLabPage(context, '/problemset', theme);
  const started = Date.now();
  await updateExtension(context);
  const updated = Date.now();
  await page.bringToFront();
  await page.waitForSelector('.oc-reload-notice', { timeout: 10_000 });
  const shown = Date.now();
  console.log(
    `notice in a visible tab: ${String(shown - updated)} ms after the update, ${String(shown - started)} ms after its start`,
  );
  judge(shown - updated < 4000, 'the notice took over 4 s in a visible tab');
  await page.close();

  // This browser calls each tab visible, so a tab in the background is one whose timers Chrome stopped.
  const { page: behind } = await openLabPage(context, '/problemset', theme);
  const session = await context.newCDPSession(behind);
  await session.send('Page.enable');
  await session.send('Page.setWebLifecycleState', { state: 'frozen' });
  await updateExtension(context);
  await new Promise((resolve) => setTimeout(resolve, 5000));
  const back = Date.now();
  await session.send('Page.setWebLifecycleState', { state: 'active' });
  await behind.bringToFront();
  await behind.waitForSelector('.oc-reload-notice', { timeout: 10_000 });
  const waited = Date.now() - back;
  console.log(`notice in a tab that Chrome had stopped: ${String(waited)} ms after it came back`);
  judge(waited < 4000, 'the notice took over 4 s in a tab that came back');
  await behind.close();
}

async function judgeTexts(context: BrowserContext): Promise<void> {
  const CODE = 'int main() {\n    return 42; // typed before the update\n}';
  const NOTE = 'A note from before the update';
  const { page } = await openLabPage(context, '/problemset/problem/4/A', theme);
  const box = page.locator('.oc-submit .oc-editor__text').first();
  await box.fill(CODE);
  await page.locator('.oc-problem-head__toolbar .oc-button', { hasText: 'Note' }).click();
  await page.locator('.oc-note .cm-content').click();
  await page.keyboard.insertText(NOTE);
  await page.waitForTimeout(1500);
  await updateExtension(context);
  await page.waitForSelector('.oc-reload-notice');
  const more = `${CODE}\n// typed after it`;
  await box.fill(more);
  let posts = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST') posts++;
  });
  await box.press('Control+Enter');
  await page.waitForLoadState('load');
  await page.waitForTimeout(3000);
  judge(posts === 0, 'a press on Submit after the update sent something');
  const isBack = (await box.inputValue()) === more;
  judge(isBack, 'the code is not back after the reload');
  if (isBack && posts === 0) proven.add('submit-reload');
  judge(!(await page.locator('.oc-reload-notice').count()), 'the notice is still there after the reload');
  if (!(await page.locator('.oc-note').isVisible()))
    await page.locator('.oc-problem-head__toolbar .oc-button', { hasText: 'Note' }).click();
  judge((await page.locator('.oc-note').innerText()).includes(NOTE), 'the note is not back after the reload');
  if (out) await page.screenshot({ path: join(out, 'after-the-reload.png') });
  await page.close();
}

/** Layers that cover the page. One that is open during the update must still close, or it blocks the page. */
const LAYERS = [
  {
    name: 'solution viewer',
    path: '/contest/2294/problem/A',
    layer: 'dialog.oc-solview[open]',
    ways: ['cross', 'Escape', 'beside'],
    open: async (page: Page) => {
      await page.locator('.oc-solutions__row', { hasText: 'Mine' }).click();
      await page.locator('.oc-solutions__item').first().click();
    },
  },
  {
    name: 'My practice',
    path: '/problemset',
    layer: '.oc-practice',
    ways: ['cross', 'Escape'],
    open: (page: Page) =>
      page.evaluate(() => {
        location.hash = '#oc-practice';
      }),
  },
  {
    name: 'large picture',
    path: '/',
    layer: '#imagePopup',
    ways: ['cross', 'Escape', 'beside'],
    open: async (page: Page) => {
      await page.evaluate(STATES.find(({ id }) => id === 'image-popup')?.run ?? '');
    },
  },
] as const;

async function judgeLayers(context: BrowserContext): Promise<void> {
  for (const { name, path, layer, ways, open: openLayer } of LAYERS)
    for (const way of ways) {
      const { page } = await openLabPage(context, path, theme);
      const box = page.locator(layer).first();
      await openLayer(page);
      await box.waitFor({ timeout: 10_000 });
      await updateExtension(context);
      await page.waitForSelector('.oc-reload-notice');
      judge(await box.isVisible(), `${name}: gone before the press`);
      if (way === 'cross') await box.locator('button[aria-label="Close"]').first().click();
      else if (way === 'Escape') await page.keyboard.press('Escape');
      else await page.mouse.click(8, 500);
      const isClosed = await box.waitFor({ state: 'hidden', timeout: 2000 }).then(
        () => true,
        () => false,
      );
      judge(isClosed, `${name}: open during the update, ${way} does not close it`);
      console.log(`${name}, ${way}: ${isClosed ? 'closes' : 'stays'}`);
      if (out) await page.screenshot({ path: join(out, `${name.replaceAll(' ', '-')}-${way}.png`) });
      await page.close();
    }
}

/**
 * A new rank: its buttons start a script of the extension, so they are off. The moment itself covers the whole page, so
 * one that is open during the update must play on, with sound too, and close in every way.
 */
async function judgePromotion(context: BrowserContext): Promise<void> {
  const HANDLE = readFixtureIndex().vars.handle ?? '';
  const PATH = `/profile/${HANDLE}`;
  // The saved pages give this person 1424.
  const last = { was: 1368, now: 1424, from: 1200, to: 1400, contest: 'Example Round', contestAt: 200 };
  const setRecord = async (record: object): Promise<void> => {
    // A page of the extension, because the list of workers can still hold one that an update has ended.
    if (!extensionId) {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      extensionId = new URL(worker.url()).host;
    }
    const own = await context.newPage();
    await own.goto(`chrome-extension://${extensionId}/popup.html`);
    await own.evaluate(
      async (items) => {
        const { sync } = (
          globalThis as unknown as { chrome: { storage: { sync: { set(items: object): Promise<void> } } } }
        ).chrome.storage;
        await sync.set(items);
      },
      { [`rankRecord:${HANDLE.toLowerCase()}`]: record },
    );
    await own.close();
  };
  await setRecord({ best: 1400, since: 100, last: { ...last, shownAt: Date.now() } });
  const openProfile = async (): Promise<{ page: Page; errors: string[] }> => {
    const { page } = await openLabPage(context, PATH, theme);
    const errors = errorsOf(page);
    await page.locator('.oc-pc-relive').getByRole('button').waitFor({ timeout: 15_000 });
    return { page, errors };
  };

  // The card keeps a place for the button only when an earlier page saw the promotion.
  const { page: earlier } = await openLabPage(context, '/', theme);
  await earlier.waitForFunction(() => localStorage.getItem('oc-replay-button-until') !== null);
  await earlier.close();
  const { page: card, errors: cardErrors } = await openProfile();
  await updateExtension(context);
  await card.waitForSelector('.oc-reload-notice');
  const row = card.getByRole('menuitem', { name: 'Relive your promotion' });
  for (const [name, button, host] of [
    ['card', card.locator('.oc-pc-relive').getByRole('button'), card.locator('.oc-pc-relive')],
    ['menu of the account', row, row],
  ] as const) {
    await card.locator('.oc-reload-notice-close').click();
    if (host === button) await card.locator('.oc-bar .oc-account').first().click();
    judge((await host.getAttribute('data-oc-off')) !== null, `Relive in the ${name}: does not look off`);
    // `force`, because the lab waits for a control that is switched off, and a person presses it.
    await button.click({ force: true });
    await card.waitForTimeout(PRESS_MS);
    judge((await card.locator('dialog.oc-rank-up').count()) === 0, `Relive in the ${name}: opens after the update`);
    judge(await card.locator('.oc-reload-notice').isVisible(), `Relive in the ${name}: a press does not say why`);
    if (out) await card.screenshot({ path: join(out, `relive-${name.replaceAll(' ', '-')}.png`) });
  }
  judge(cardErrors.length === 0, `Relive: script errors ${JSON.stringify(cardErrors)}`);
  await card.close();

  for (const way of ['Continue', 'Escape', 'beside'] as const) {
    const { page, errors } = await openProfile();
    await page.locator('.oc-pc-relive').getByRole('button').click();
    const scene = page.locator('dialog.oc-rank-up');
    await scene.waitFor();
    await scene.getByRole('button', { name: 'Continue' }).waitFor();
    await updateExtension(context);
    await page.waitForSelector('.oc-reload-notice', { state: 'attached' });
    judge((await scene.count()) === 1, `rank up moment, ${way}: gone before the press`);
    const sound = scene.getByRole('button', { name: /^(Play with sound|Mute)$/ });
    const label = await sound.innerText();
    await sound.click();
    await page.waitForTimeout(PRESS_MS);
    judge((await sound.innerText()) !== label, `rank up moment: "${label}" does nothing after the update`);
    // The first press only shows the finished picture, the second one closes it.
    for (let count = 0; count < 2 && (await scene.count()); count++) {
      if (way === 'Continue') await scene.getByRole('button', { name: 'Continue' }).click();
      else if (way === 'Escape') await page.keyboard.press('Escape');
      else await page.mouse.click(8, 500);
      await page.waitForTimeout(700);
    }
    const isClosed = (await scene.count()) === 0;
    judge(isClosed, `rank up moment, open during the update: ${way} does not close it`);
    judge(await page.locator('.oc-reload-notice').isVisible(), `rank up moment, ${way}: no notice after it`);
    judge(errors.length === 0, `rank up moment, ${way}: script errors ${JSON.stringify(errors)}`);
    if (isClosed && way === 'Continue') proven.add('rank-up-moment');
    console.log(`rank up moment, ${way}: ${isClosed ? 'closes' : 'stays'}`);
    await page.close();
  }

  // Under an open share window the moment waits. Both must end by a press, and the picture must still be saved.
  {
    const { page, errors } = await openProfile();
    await page.locator('.oc-pc-relive').getByRole('button').click();
    const scene = page.locator('dialog.oc-rank-up');
    const share = scene.getByRole('button', { name: 'Share' });
    await share.waitFor();
    await share.click();
    const window = page.locator('dialog.oc-share');
    await window.waitFor({ timeout: 15_000 });
    await updateExtension(context);
    await page.waitForSelector('.oc-reload-notice', { state: 'attached' });
    judge((await share.count()) === 0, 'rank up moment: Share is still there after the update and can do nothing');
    const story = window.getByRole('button', { name: 'Story' });
    await story.click();
    judge((await story.getAttribute('aria-pressed')) === 'true', 'share window: a shape does nothing after the update');
    const areDrawn = await page
      .waitForFunction(
        () =>
          [...document.querySelectorAll<HTMLCanvasElement>('dialog.oc-share canvas')]
            .filter((canvas) => canvas.checkVisibility())
            .every(
              (canvas) =>
                canvas.width > 0 &&
                canvas
                  .getContext('2d')
                  ?.getImageData(0, 0, canvas.width, canvas.height)
                  .data.some((value) => value > 0),
            ),
        null,
        { timeout: 10_000 },
      )
      .then(
        () => true,
        () => false,
      );
    judge(areDrawn, 'share window: a poster stays empty after the update');
    const download = page.waitForEvent('download', { timeout: 15_000 }).catch(() => null);
    await window.getByRole('button', { name: 'Save picture' }).click();
    judge((await download) !== null, 'share window: Save picture saves nothing after the update');
    if (out) await page.screenshot({ path: join(out, 'share-window.png') });
    await window.getByRole('button', { name: 'Close' }).click();
    const isClosed = await window.waitFor({ state: 'detached', timeout: 2000 }).then(
      () => true,
      () => false,
    );
    judge(isClosed, 'share window: its cross does not close it after the update');
    if (isClosed) proven.add('share-window');
    judge(errors.length === 0, `share window: script errors ${JSON.stringify(errors)}`);
    console.log(`share window, open during the update: ${isClosed ? 'closes' : 'stays'}`);
    await page.close();
  }

  // One that opened by itself, closed after the update: the new version must not celebrate the same rank again.
  const FIRST_SHOWING_MS = 30_000;
  await setRecord({ best: 1200, since: 100 });
  const step = (at: number, oldRating: number, newRating: number): object => ({
    ...{ contestId: at, contestName: last.contest, handle: HANDLE, rank: 7 },
    ...{ ratingUpdateTimeSeconds: at, oldRating, newRating },
  });
  await context.route(
    ({ pathname }) => pathname === '/api/user.rating',
    (route) =>
      route.fulfill({
        json: { status: 'OK', result: [step(50, 0, last.was), step(last.contestAt, last.was, last.now)] },
      }),
  );
  const { page } = await openLabPage(context, '/', theme);
  const scene = page.locator('dialog.oc-rank-up');
  await scene.waitFor({ timeout: FIRST_SHOWING_MS });
  await updateExtension(context);
  await page.waitForSelector('.oc-reload-notice', { state: 'attached' });
  for (let count = 0; count < 2 && (await scene.count()); count++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(700);
  }
  judge((await scene.count()) === 0, 'rank up moment that opened by itself: Escape does not close it');
  await page.locator('.oc-reload-notice').getByRole('button', { name: 'Reload' }).click();
  await page.waitForLoadState('load');
  // The page has looked at the rank when it keeps a place for the button, or when it celebrates again.
  await page.waitForFunction(
    () =>
      localStorage.getItem('oc-replay-button-until') !== null || document.querySelector('dialog.oc-rank-up') !== null,
  );
  const opensAgain = await scene.waitFor({ timeout: 10_000 }).then(
    () => true,
    () => false,
  );
  judge(!opensAgain, 'rank up moment: opens again after the reload');
  judge(!(await page.locator('.oc-reload-notice').count()), 'rank up moment: the notice is back after the reload');
  console.log(`rank up moment, after the reload: ${opensAgain ? 'opens again' : 'stays closed'}`);
  await page.close();
}

/**
 * A post without an answer leaves "Post anyway" in the editor. The editor ends with the extension, and the form of the
 * site goes on with the text. The button must not stay behind, or a press on it does nothing.
 */
async function judgePostAnyway(context: BrowserContext): Promise<void> {
  const PATH = '/blog/entry/159570';
  const WORDS = 'A reply that got no answer';
  let posts = 0;
  const { page } = await openLabPage(context, PATH, theme, async (tab) => {
    tab.on('dialog', (dialog) => void dialog.accept());
    await tab.route(/\/data\//, (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/data/new-comment-reply') {
        posts++;
        return route.abort('failed');
      }
      const action = new URLSearchParams(route.request().postData() ?? '').get('action');
      const draft = action === 'put' ? 'OK' : action === 'getKey' ? { publicKey: 'lab', key: 'lab' } : [];
      const markup = { hasSourceCodeWithoutMarkup: 'false', isRussianComment: 'false' };
      const body = pathname === '/data/draft' ? draft : pathname === '/data/checkMarkupTextDataPage' ? markup : {};
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    });
  });
  await page.waitForFunction(
    () => !!(window as unknown as { jQuery?: { fn: { drafts?: unknown } } }).jQuery?.fn.drafts,
  );
  await page.waitForTimeout(700);
  await page.locator('a.new-root-comment').click();
  const form = page.locator('form[data-oc-editor-place]');
  await form.locator('.oc-comment-editor__foot').waitFor({ timeout: 15_000 });
  const box = page.locator('.comment:not(.comment-reply-prototype) > .comment-table form.commentReplyForm textarea');
  await box.focus();
  await page.keyboard.insertText(WORDS);
  // The look for the sent text into the thread fails, so the editor leaves the choice to the person.
  await page.route(
    ({ pathname }) => pathname === PATH,
    (route) => (route.request().resourceType() === 'document' ? route.fallback() : route.abort('failed')),
  );
  const post = form.locator('.oc-comment-editor__go > button').first();
  await post.click();
  await page
    .getByText(/We do not know/)
    .first()
    .waitFor({ timeout: 10_000 });
  const anyway = page.getByRole('button', { name: 'Post anyway', exact: true });
  if (!(await anyway.isVisible())) await post.click();
  await anyway.waitFor({ timeout: 10_000 });
  const postsBefore = posts;
  await updateExtension(context);
  await page.waitForSelector('.oc-reload-notice');
  judge((await anyway.count()) === 0, 'Post anyway: the button stays after the update, and its editor is gone');
  judge((await box.inputValue()) === WORDS, 'Post anyway: the text is not in the form after the update');
  judge(posts === postsBefore, 'Post anyway: the update sent the text again');
  console.log(`Post anyway: ${String(await anyway.count())} buttons after the update, the text stays in the form`);
  if (out) await page.screenshot({ path: join(out, 'post-anyway.png') });
  await page.close();
}

/** The controls that no page shows as it opens: each stands in a state that MARK_CASES makes. */
async function judgeMarks(context: BrowserContext, one: (typeof MARK_CASES)[number]): Promise<void> {
  const { name, path, width = 1440, height = 1000, settings, stored, served, answers = {}, before, after, marks } = one;
  await saveSettings(context, { theme, ...settings });
  if (stored)
    await context.serviceWorkers()[0]?.evaluate(async (items) => {
      const { local } = (
        globalThis as unknown as { chrome: { storage: { local: { set(items: object): Promise<void> } } } }
      ).chrome.storage;
      await local.set(items);
    }, stored);
  const { page } = await openLabPage(context, path, theme, async (tab) => {
    await tab.setViewportSize({ width, height });
    if (served) {
      // The worker of the mirror would answer for the page before a route sees the request.
      const session = await context.newCDPSession(tab);
      await session.send('Network.enable');
      await session.send('Network.setBypassServiceWorker', { bypass: true });
      await tab.route(
        (url) => url.pathname === path,
        async (route) => {
          if (route.request().resourceType() !== 'document') return route.fallback();
          const response = await route.fetch();
          return route.fulfill({ response, body: served(await response.text()) });
        },
      );
    }
    for (const [address, json] of Object.entries(answers))
      await tab.route(`**${address}`, (route) => route.fulfill({ json }));
  });
  await page.waitForTimeout(1000);
  await before?.(page);
  await page.evaluate(SCRIPT);
  await ask(page, 'learnNoise()');
  await updateExtension(context);
  await page.waitForSelector('.oc-reload-notice', { timeout: 5000 });
  await page.waitForTimeout(500);
  const errors = errorsOf(page);
  await after?.(page);
  for (const mark of marks) {
    const pressed = await press(page, `mark:${mark}`);
    if (pressed?.aim.isWriting) {
      await page.keyboard.insertText('typed after the update');
      const isTyped = await page.evaluate(() => {
        const box = document.activeElement;
        const text =
          box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement ? box.value : box?.textContent;
        return !!text?.includes('typed after the update');
      });
      if (isTyped && !pressed.aim.isOff) proven.add(mark);
      judge(isTyped, `${name}: "${mark}" takes no text`);
    } else {
      if (pressed) prove(pressed);
      judge(
        !!pressed && !pressed.aim.isOff && pressed.effect.length > 0,
        `${name}: "${mark}" ${pressed ? `does nothing${pressed.aim.isOff ? ', it is off' : ''}` : 'is not there to press'}`,
      );
    }
  }
  judge(errors.length === 0, `${name}: script errors ${JSON.stringify([...new Set(errors)])}`);
  if (out) await page.screenshot({ path: join(out, `mark-${name.replaceAll(/[ ,]+/g, '-')}.png`) });
  console.log(`${name}: pressed ${marks.join(', ')}`);
  await page.close();
}

/** Runs in the page: draws each surface of the bottom edge once and names those that reach into the strip of Zen. */
function surfacesOverTheStrip(): string[] {
  const strip = document.querySelector('.oc-submit--problem')?.getBoundingClientRect();
  if (!strip) return ['nothing, because there is no strip'];
  const surfaces = {
    toast: '<div class="oc-toasts"><div class="oc oc-toast">Saved</div></div>',
    'reading width': '<div class="oc oc-reading-notice">Reading width</div>',
    'full screen hint': '<div class="oc oc-fs-pill" data-oc-shown data-oc-place="bottom">Full screen</div>',
    'message of Codeforces':
      '<div id="jGrowl" class="bottom-right jGrowl"><div class="jGrowl-notification">Copied</div></div>',
  };
  return Object.entries(surfaces).flatMap(([name, html]) => {
    const holder = document.createElement('div');
    holder.innerHTML = html;
    const surface = holder.firstElementChild;
    if (!surface) return [name];
    document.body.append(surface);
    const { bottom, height } = surface.getBoundingClientRect();
    surface.remove();
    return height > 0 && bottom <= strip.top ? [] : [`${name} (${String(Math.round(bottom - strip.top))} px)`];
  });
}

/** The notice may lie over the text of the page, which scrolls, and over no control that stands still. */
async function judgeCover(context: BrowserContext): Promise<void> {
  const isInZen = async (page: Page): Promise<boolean> => (await page.locator('html[data-oc-zen]').count()) > 0;
  for (const width of [1440, 390])
    for (const isZen of [false, true]) {
      const where = `${String(width)} px${isZen ? ', Zen' : ''}`;
      const { page } = await openLabPage(context, '/contest/2294/problem/A', theme);
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      if ((await isInZen(page)) !== isZen) await page.keyboard.press('z');
      await page.waitForTimeout(1500);
      judge((await isInZen(page)) === isZen, `${where}: the page is not as the check wants it`);
      if (isZen) {
        const low = await page.evaluate(surfacesOverTheStrip);
        judge(low.length === 0, `${where}: over the submit strip lies ${low.join(', ')}`);
        console.log(`${where}: ${String(low.length)} surfaces lie over the submit strip`);
      }
      await page.evaluate(SCRIPT);
      await updateExtension(context);
      await page.waitForSelector('.oc-reload-notice');
      await page.waitForTimeout(500);
      const covered = await ask<string[]>(page, 'underNotice()');
      judge(covered.length === 0, `${where}: the notice covers ${JSON.stringify(covered)}`);
      console.log(`${where}: the notice covers ${String(covered.length)} controls`);
      if (out) await page.screenshot({ path: join(out, `cover-${String(width)}${isZen ? '-zen' : ''}.png`) });
      await page.close();
    }
}

try {
  for (const page of PAGES) {
    if (!page.name.includes(only)) continue;
    let works = new Map<string, readonly string[]>();
    await inNewBrowser(async (context) => {
      works = await findWhatWorks(context, page.path);
    });
    await inNewBrowser((context) => judgePage(context, page, works));
  }
  for (const one of MARK_CASES)
    if (!only || only === 'marks' || only === one.name)
      await inNewBrowser((context) => judgeMarks(context, one)).catch((error: unknown) => {
        judge(false, `${one.name}: ${String(error).split('\n')[0] ?? ''}`);
      });
  if (!only || only === 'layers') await inNewBrowser(judgeLayers);
  if (!only || only === 'promotion') await inNewBrowser(judgePromotion);
  if (!only || only === 'cover') await inNewBrowser(judgeCover);
  if (!only || only === 'texts') {
    await inNewBrowser(judgeTexts);
    await inNewBrowser(judgePostAnyway);
  }
  if (!only || only === 'time') await inNewBrowser(judgeTime);
  if (!only) {
    for (const name of [...claimed].filter((one) => !proven.has(one)).sort())
      judge(
        false,
        `"${name}" is marked as working alone, and no press proved it: prove it here, or take the mark away`,
      );
    console.log(`${String(proven.size)} of ${String(claimed.size)} marks proved`);
  }
} finally {
  rmSync(COPY_DIR, { recursive: true, force: true });
}
if (faults.length) {
  console.log(`${String(faults.length)} faults`);
  process.exitCode = 1;
}
