/**
 * The rank up moment (D283) in a real browser. It fails when a new rank does not open the moment, opens it twice, in
 * two tabs or while a round runs, when Esc, the keys or the focus do not behave, when a word leaves the window or
 * stands on another one, when a part of the symbol touches the large number, when reduced motion still moves, when Classic opens it by itself, when a block of the page
 * behind moves in any frame, and when that page is not as it was after it. It also fails when the sound is not heard with
 * the picture, when a part locks without its strike, and when the moment sounds before a press or in a hidden tab. With
 * several rounds since the last visit it fails when a rating that is gone stands beside the rank, or the card names a
 * round that did not bring it.
 *
 * pnpm lab derive-profiles && pnpm exec tsx tools/lab/checks/rank-up.mts <lab build> [--out <folder for pictures>]
 *   [--parts moment,calm,tabs,round,classic,replay,sound,still,sizes,air,ranks,rounds]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page, Worker } from 'playwright';
import { PNG } from 'pngjs';

import { launchLab } from '../browser';
import { withRoundRunning } from '../derived-round';
import { NEW_ACCOUNTS, openAsNewAccount } from '../new-account';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, parts: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const parts = options.parts?.split(',');

/** The saved profile of this invented person is the only one that the header and the card both know as their own. */
const { handle } = NEW_ACCOUNTS.newbie;
const RECORD = `rankRecord:${handle}`;
const CONTEST = 2294;
const SCENE = 'dialog.oc-rank-up';
/** The moment waits for 1.2 s without a touch; a busy machine needs far longer. */
const OPENS_WITHIN_MS = 30_000;
const STAYS_SILENT_MS = 8000;
const FULL_LENGTH_MS = 7000;

interface Step {
  readonly name: string;
  readonly best: number | null;
  readonly was: number;
  readonly now: number;
  /** Every rating of the person, when the history has more rounds than the one that brought the rank. */
  readonly ratings?: readonly number[];
}
const SPECIALIST: Step = { name: 'specialist', best: 1200, was: 1368, now: 1417 };
const EXPERT: Step = { name: 'expert', best: 1400, was: 1574, now: 1612 };
const STEPS: readonly Step[] = [
  { name: 'first', best: null, was: 0, now: 1391 },
  { name: 'pupil', best: 0, was: 1177, now: 1224 },
  SPECIALIST,
  EXPERT,
  { name: 'candidate-master', best: 1600, was: 1871, now: 1923 },
  { name: 'master', best: 1900, was: 2083, now: 2131 },
  { name: 'international-master', best: 2100, was: 2274, now: 2318 },
  { name: 'grandmaster', best: 2300, was: 2377, now: 2421 },
  { name: 'international-grandmaster', best: 2400, was: 2561, now: 2634 },
  { name: 'legendary-grandmaster', best: 2600, was: 2962, now: 3017 },
  { name: 'tourist', best: 3000, was: 3961, now: 4009 },
];

const faults: string[] = [];
let judged = 0;
function expect(isTrue: boolean, fault: string): void {
  judged++;
  if (isTrue) return;
  faults.push(fault);
  console.error(fault);
}

interface Storage {
  get(key: string | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}
interface WorkerChrome {
  chrome: { storage: { sync: Storage; local: Storage } };
}

const workerOf = async (context: BrowserContext): Promise<Worker> =>
  context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));

/** A person whose record is from before the promotion, and a browser that has no rating history yet. */
async function beforePromotion(context: BrowserContext, { best }: Step): Promise<void> {
  const worker = await workerOf(context);
  await worker.evaluate(
    async ([key, record]) => {
      const { sync, local } = (globalThis as unknown as WorkerChrome).chrome.storage;
      await local.remove(Object.keys(await local.get(null)).filter((name) => name.startsWith('cache:')));
      await sync.set({ [key]: record });
    },
    [RECORD, { best, since: 100 }] as const,
  );
}

const storedRecord = async (
  context: BrowserContext,
): Promise<{ best?: number; last?: { shownAt: number; contest: string } } | undefined> =>
  (await workerOf(context)).evaluate(
    async (key) =>
      (await (globalThis as unknown as WorkerChrome).chrome.storage.sync.get(key))[key] as
        { best?: number } | undefined,
    RECORD,
  );

interface FirstFrames {
  /** The largest strength of the scene in the frames before its clock ran, and whether light was drawn in them. */
  warm?: { strongest: number; drawn: boolean };
}
/** Runs in the page: notes how the scene looks until its clock starts. A named inner function would not reach the page. */
function watchFirstFrames(): void {
  const seen = { strongest: 0, drawn: false };
  const timer = setInterval(() => {
    const root = document.querySelector('dialog.oc-rank-up > div')?.shadowRoot;
    const animations = root?.getAnimations() ?? [];
    if (animations.some(({ playState }) => playState === 'running')) {
      (globalThis as FirstFrames).warm = seen;
      clearInterval(timer);
      return;
    }
    const scene = root?.querySelector('.oc-moment');
    if (!scene || !animations.some(({ currentTime }) => Number(currentTime) > 0)) return;
    seen.drawn = true;
    seen.strongest = Math.max(seen.strongest, Number(getComputedStyle(scene).opacity));
  }, 4);
}

/** The rating that the pages and the API give this person now. */
let present: Step = EXPERT;

/** A part that fails half-way leaves its browser open, and an open browser keeps the slot and the whole check. */
const openLabs: { close(): Promise<void> }[] = [];

async function launch(viewport = { width: 1536, height: 730 }, pageScrollbars = false) {
  const base = { build: build ?? '', viewport, scale: 1 };
  const lab = await launchLab({ ...base, keepProfile: false, userSettings: false, pageScrollbars });
  openLabs.push(lab);
  await lab.context.route(
    (url) => url.pathname === '/api/user.rating',
    (route) => {
      const { was, now, ratings } = present;
      const step = (at: number, oldRating: number, newRating: number) => ({
        ...{ contestId: at, contestName: `Example Round ${String(at)}`, handle, rank: 7 },
        ...{ ratingUpdateTimeSeconds: at, oldRating, newRating },
      });
      if (ratings) {
        // The first round is from before the last visit, and the last one is round 1700000000, as in the other parts.
        const timeOf = (at: number): number => (at ? 1_700_000_000 - (ratings.length - 1 - at) * 86_400 : 50);
        const result = ratings.map((rating, at) => step(timeOf(at), ratings[at - 1] ?? 0, rating));
        return route.fulfill({ json: { status: 'OK', result } });
      }
      const result = was ? [step(50, 0, was), step(1_700_000_000, was, now)] : [step(1_700_000_000, 0, now)];
      return route.fulfill({ json: { status: 'OK', result } });
    },
  );
  // The compiler of this file wraps inner functions in a helper that a page does not have.
  await lab.context.addInitScript('globalThis.__name = (inner) => inner');
  await lab.context.addInitScript(watchFirstFrames);
  return lab.context;
}

async function open(
  context: BrowserContext,
  theme: string,
  path = '/',
  edit: (html: string) => string = (html) => html,
): Promise<Page> {
  const account = { ...NEW_ACCOUNTS.newbie, rating: present.now };
  const { page, pageErrors } = await openAsNewAccount(context, account, path, theme, {
    wait: 'quiet',
    edit: (html) => edit(html.replaceAll('>372<', `>${String(present.now)}<`)),
  });
  page.on('pageerror', (error) => {
    expect(false, `page error: ${error.message}`);
  });
  for (const error of pageErrors) expect(false, `page error: ${error}`);
  return page;
}

const isOpenWithin = (page: Page, ms: number): Promise<boolean> =>
  page.waitForSelector(SCENE, { state: 'attached', timeout: ms }).then(
    () => true,
    () => false,
  );
const isGone = (page: Page): Promise<boolean> =>
  page.waitForSelector(SCENE, { state: 'detached', timeout: 5000 }).then(
    () => true,
    () => false,
  );

/** What the person sees of the scene: words that leave the window or stand on another, the focus, and what moves. */
const look = (page: Page) =>
  page.evaluate((selector) => {
    const root = document.querySelector(`${selector} > div`)?.shadowRoot;
    if (!root) return null;
    const seeing = { opacityProperty: true, visibilityProperty: true };
    // The letters of the name fade one by one and the name itself does not. On a light page the words have a white copy
    // for the coloured light, which must be gone at the end.
    const shown = [...root.querySelectorAll<HTMLElement>('.eyebrow, .name, .score, .say, .oc-gem')].filter((node) =>
      (node.matches('.name') ? [...node.querySelectorAll('*')].filter((part) => !part.childElementCount) : [node]).some(
        (part) => part.checkVisibility(seeing),
      ),
    );
    const boxes = shown.map((node) => ({ name: node.className, box: node.getBoundingClientRect() }));
    const out = boxes.filter(
      ({ box }) => box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1,
    );
    const hits = boxes.flatMap((a, at) =>
      boxes
        .slice(at + 1)
        .filter(
          (b) =>
            a.box.left < b.box.right - 2 &&
            b.box.left < a.box.right - 2 &&
            a.box.top < b.box.bottom - 2 &&
            b.box.top < a.box.bottom - 2,
        )
        .map((b) => `${a.name} on ${b.name}`),
    );
    return {
      words: shown.map((node) => node.textContent).join(' | '),
      out: out.map(({ name }) => name),
      hits,
      // Any press on the finished scene closes it, so a covered button would go unnoticed.
      covered: [...root.querySelectorAll('.oc-gem')]
        .filter((button) => {
          const box = button.getBoundingClientRect();
          const top = root.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return top?.closest('.oc-gem') !== button;
        })
        .map((button) => button.textContent.trim()),
      // When the feathers of each side start: two wings that open unevenly look broken.
      wings: ['46', '82'].map((edge) =>
        root
          .getAnimations()
          .map(({ effect }) => effect as KeyframeEffect)
          .filter(({ target }) => (target as SVGElement | null)?.dataset.root?.startsWith(`${edge} `))
          .map((effect) => Math.round(Number(effect.getTiming().delay)))
          .sort((a, b) => a - b)
          .join(' '),
      ),
      focus: root.activeElement?.textContent.trim() ?? '',
      running: root.getAnimations().filter((animation) => animation.playState === 'running').length,
      label: document.querySelector(selector)?.getAttribute('aria-label') ?? '',
      scroll: scrollY,
      continueHeight:
        ([...root.querySelectorAll('.acts .oc-gem')].at(-1)?.getBoundingClientRect().height ?? 0) / innerHeight,
      pageWidth: document.body.getBoundingClientRect().width,
      pageFocus: document.activeElement?.tagName ?? '',
    };
  }, SCENE);

/** Read from the picture: no layer paints into the room of a scrollbar, and no size in the page tells that. */
async function reachesTheRightEdge(page: Page): Promise<boolean> {
  const { width, height, data } = PNG.sync.read(await page.screenshot());
  const colorAt = (x: number): number[] => {
    const at = ((height - 10) * width + x) * 4;
    return [...data.subarray(at, at + 3)];
  };
  const inside = colorAt(width - 20);
  return colorAt(width - 2).every((value, channel) => Math.abs(value - (inside[channel] ?? 0)) < 4);
}

async function judgeRest(page: Page, where: string, title: RegExp): Promise<void> {
  const seen = await look(page);
  expect(seen !== null, `${where}: the scene has no content`);
  if (!seen) return;
  expect(title.test(seen.label), `${where}: a screen reader hears "${seen.label}"`);
  const heard = await page.locator(SCENE).ariaSnapshot();
  expect(
    /heading "(You (?:are now|became) .+\. Rating \d+ to \d+, plus \d+|Your first rank is .+\. Rating \d+)\."/.test(
      heard,
    ) && !/text: ("?[\d+]|You are now|You became|Your first rank)/.test(heard),
    `${where}: a screen reader reads on with ${heard}`,
  );
  expect(seen.words.includes('Continue') && seen.words.includes('Play with sound'), `${where}: shows "${seen.words}"`);
  expect(
    seen.continueHeight >= 0.05,
    `${where}: Continue has ${(seen.continueHeight * 100).toFixed(1)}% of the height`,
  );
  expect(await reachesTheRightEdge(page), `${where}: a strip at the right edge shows the page`);
  expect(seen.wings[0] === seen.wings[1], `${where}: the left and the right wing open at other times`);
  expect(seen.out.length === 0, `${where}: outside the window: ${seen.out.join(', ')}`);
  expect(seen.covered.length === 0, `${where}: the mouse does not reach ${seen.covered.join(', ')}`);
  expect(seen.hits.length === 0, `${where}: ${seen.hits.join('; ')}`);
}

async function picture(page: Page, name: string): Promise<void> {
  if (out) await page.screenshot({ path: join(out, `${name}.png`) });
}

/** Esc shows the finished picture at once, and the next Esc gives the page back as it was. */
async function leaveWithEsc(page: Page, where: string, scroll: number): Promise<void> {
  const during = (await look(page))?.pageWidth;
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  if (await page.locator(SCENE).count()) await page.keyboard.press('Escape');
  expect(await isGone(page), `${where}: Esc does not close it`);
  const after = await page.evaluate(() => ({
    scroll: scrollY,
    width: document.body.getBoundingClientRect().width,
  }));
  expect(after.scroll === scroll, `${where}: the page was at ${String(scroll)} px and is at ${String(after.scroll)}`);
  expect(
    after.width === during,
    `${where}: the page is ${String(during)} px wide under it and ${String(after.width)} px after`,
  );
}

const isWanted = (name: string): boolean => !parts || parts.includes(name);

const themes = ['overclock-dark', 'overclock-light'] as const;

/** Opens once, holds the focus, answers the keys, leaves with Esc and stays away on the next visit. */
async function moment(): Promise<void> {
  const context = await launch();
  for (const step of [SPECIALIST, EXPERT]) {
    for (const theme of themes) {
      const where = `${step.name}, ${theme}`;
      present = step;
      await beforePromotion(context, step);
      const page = await open(context, theme);
      const isShown = await isOpenWithin(page, OPENS_WITHIN_MS);
      expect(isShown, `${where}: a new rank opens nothing`);
      if (!isShown) {
        await page.close();
        continue;
      }
      expect((await look(page))?.focus === 'Continue', `${where}: Continue has not the focus`);
      await page.waitForTimeout(FULL_LENGTH_MS);
      await judgeRest(page, where, new RegExp(`${step.name}.*${String(step.now)}`, 'i'));
      expect((await look(page))?.running === 0, `${where}: something still moves at the end`);
      const warm = await page.evaluate(() => (globalThis as FirstFrames).warm);
      expect(warm?.drawn === true, `${where}: the clock starts before the first drawing, which drops its first frames`);
      expect((warm?.strongest ?? 1) < 0.01, `${where}: the first drawing can be seen`);
      await picture(page, `moment-${step.name}-${theme}`);

      const order: string[] = [];
      // Three buttons, and one stop at the browser itself.
      for (let press = 0; press < 4; press++) {
        await page.keyboard.press('Tab');
        order.push((await look(page))?.focus ?? '');
      }
      expect(
        ['Play with sound', 'Share', 'Continue'].every((name) => order.includes(name)),
        `${where}: Tab goes ${order.join(', ')}`,
      );
      await page.keyboard.press('ControlOrMeta+k');
      await page.keyboard.press('PageDown');
      await page.waitForTimeout(300);
      expect((await page.locator('.oc-palette:visible').count()) === 0, `${where}: a key reaches the page behind`);
      await leaveWithEsc(page, where, 0);
      await page.keyboard.press('PageDown');
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => scrollY > 0), `${where}: the page does not scroll after it`);
      await page.close();

      const again = await open(context, theme);
      expect(!(await isOpenWithin(again, STAYS_SILENT_MS)), `${where}: opens again on the next visit`);
      await again.close();
    }
  }
  // Esc while it still moves: the first press only shows the finished picture.
  present = EXPERT;
  await beforePromotion(context, EXPERT);
  const page = await open(context, 'overclock-dark');
  if (await isOpenWithin(page, OPENS_WITHIN_MS)) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const seen = await look(page);
    expect(seen !== null, 'the first Esc closes the moment instead of finishing it');
    expect(seen?.running === 0 && seen.words.includes('Continue'), 'the first Esc does not finish the picture');
    await page.keyboard.press('Enter');
    expect(await isGone(page), 'Enter on Continue does not close it');
  } else expect(false, 'Esc: nothing opened');
  // A rank that is lost stays without a word.
  present = { ...EXPERT, was: 1612, now: 1580 };
  const lost = await open(context, 'overclock-dark');
  expect(!(await isOpenWithin(lost, STAYS_SILENT_MS)), 'a lost rank opens the moment');
}

async function calm(): Promise<void> {
  const context = await launch();
  context.on('page', (page) => void page.emulateMedia({ reducedMotion: 'reduce' }));
  for (const theme of themes) {
    present = EXPERT;
    await beforePromotion(context, EXPERT);
    const page = await open(context, theme);
    const where = `reduced motion, ${theme}`;
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), `${where}: is not on`);
    expect(await isOpenWithin(page, OPENS_WITHIN_MS), `${where}: opens nothing`);
    await page.waitForTimeout(900);
    expect((await look(page))?.running === 0, `${where}: something moves`);
    await judgeRest(page, where, /expert.*1612/i);
    await picture(page, `calm-${theme}`);
    await page.keyboard.press('Escape');
    expect(await isGone(page), `${where}: one Esc does not close the finished picture`);
    await page.close();
  }
}

async function tabs(): Promise<void> {
  const context = await launch();
  present = EXPERT;
  await beforePromotion(context, EXPERT);
  const pages = await Promise.all([open(context, 'overclock-dark'), open(context, 'overclock-dark')]);
  await Promise.race(pages.map((page) => page.waitForSelector(SCENE, { state: 'attached', timeout: OPENS_WITHIN_MS })));
  await pages[0].waitForTimeout(STAYS_SILENT_MS);
  const counts = await Promise.all(pages.map((page) => page.locator(SCENE).count()));
  expect(counts.reduce((sum, count) => sum + count, 0) === 1, `two tabs at once: ${counts.join(' and ')} moments`);
}

async function round(): Promise<void> {
  const context = await launch();
  present = EXPERT;
  await beforePromotion(context, EXPERT);
  // The list of friends goes through the same hands and has no state of a contest.
  const inRound = await open(context, 'overclock-dark', `/contest/${String(CONTEST)}`, (html) =>
    html.includes('contest-state-regular">Practice<') ? withRoundRunning(html, CONTEST) : html,
  );
  expect(!(await isOpenWithin(inRound, STAYS_SILENT_MS)), 'opens on a page of a running contest');
  const home = await open(context, 'overclock-dark');
  expect(!(await isOpenWithin(home, STAYS_SILENT_MS)), 'opens on the home page while the round runs');
  expect((await storedRecord(context))?.last === undefined, 'a silent page used up the promotion');
  await inRound.close();
  await home.evaluate(() => {
    localStorage.removeItem('oc-contest-ends-at');
  });
  await home.close();
  const after = await open(context, 'overclock-dark');
  expect(await isOpenWithin(after, OPENS_WITHIN_MS), 'does not open on the first page after the round');
}

async function classic(): Promise<void> {
  const context = await launch();
  present = EXPERT;
  await beforePromotion(context, EXPERT);
  const page = await open(context, 'classic');
  expect(!(await isOpenWithin(page, STAYS_SILENT_MS)), 'Classic opens the moment by itself');
  expect((await storedRecord(context))?.last !== undefined, 'Classic does not note the promotion for the search');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('relive', { delay: 40 });
  await page.getByText('Relive your promotion').first().waitFor({ timeout: 10_000 });
  await page.keyboard.press('Enter');
  expect(await isOpenWithin(page, 10_000), 'the search does not play the moment in Classic');
  await page.waitForTimeout(FULL_LENGTH_MS);
  await page.mouse.move(300, 300);
  await page.waitForTimeout(400);
  await judgeRest(page, 'Classic', /expert.*1612/i);
  await picture(page, 'classic');
  await leaveWithEsc(page, 'Classic', 0);
  await page.close();
  // The person changes to another look: a rank reached in Classic is old news there.
  const later = await open(context, 'overclock-dark');
  expect(!(await isOpenWithin(later, STAYS_SILENT_MS)), 'a rank reached in Classic opens later in Dark');
}

async function replay(): Promise<void> {
  const context = await launch();
  for (const theme of themes) {
    present = EXPERT;
    await beforePromotion(context, EXPERT);
    const first = await open(context, theme);
    await isOpenWithin(first, OPENS_WITHIN_MS);
    await first.close();
    const page = await open(context, theme, `/profile/${handle}`);
    const button = page.locator('.oc-pc-relive').getByRole('button');
    const where = `replay, ${theme}`;
    expect((await button.count()) === 1, `${where}: the profile has no button`);
    expect(await page.evaluate(() => document.querySelector('[data-oc-relive]') !== null), `${where}: no dot`);
    await picture(page, `profile-${theme}`);
    await button.click();
    expect(await isOpenWithin(page, 10_000), `${where}: the button plays nothing`);
    await page.waitForTimeout(FULL_LENGTH_MS + 1500);
    expect(!(await look(page))?.words.includes('Continue'), `${where}: the buttons stay in the finished picture`);
    await page.mouse.move(400, 300);
    await page.waitForTimeout(500);
    await judgeRest(page, where, /expert.*1612/i);
    await leaveWithEsc(page, where, 0);
    expect(await page.evaluate(() => !document.querySelector('[data-oc-relive]')), `${where}: the dot stays`);
    await (
      await workerOf(context)
    ).evaluate((key) => (globalThis as unknown as WorkerChrome).chrome.storage.sync.remove([key]), RECORD);
    await page.waitForTimeout(500);
    expect((await page.locator('.oc-pc-relive').count()) === 0, `${where}: the button stays after a clear`);
    await page.close();
  }
}

interface Listening {
  ear?: {
    made: number;
    context: AudioContext;
    out: AnalyserNode;
    /** The first note since the clock of the sound last stood still, in seconds of that clock. */
    firstNote: number;
    /** How many voices start at each time. A strike of steel is eight at once. */
    voices: Map<number, number>;
  };
}
/** Runs in the world of the extension: listens to every sound that the scene makes from now on. */
function listen(): void {
  const { AudioContext: Original } = globalThis;
  const world = globalThis as Listening;
  globalThis.AudioContext = class extends Original {
    constructor(options?: AudioContextOptions) {
      super(options);
      const out = new AnalyserNode(this, { fftSize: 2048 });
      out.connect(super.destination);
      world.ear = { made: (world.ear?.made ?? 0) + 1, context: this, out, firstNote: Infinity, voices: new Map() };
    }
    override get destination(): AudioDestinationNode {
      return (world.ear?.out ?? super.destination) as AudioDestinationNode;
    }
    override suspend(): Promise<void> {
      if (world.ear) Object.assign(world.ear, { firstNote: Infinity, voices: new Map() });
      return super.suspend();
    }
  };
  const start = Reflect.get(OscillatorNode.prototype, 'start') as (at?: number) => void;
  OscillatorNode.prototype.start = function (at = 0) {
    const { ear } = world;
    ear?.voices.set(at, (ear.voices.get(at) ?? 0) + 1);
    start.call(this, at);
  };
  const setValue = Reflect.get(AudioParam.prototype, 'setValueAtTime') as (value: number, at: number) => AudioParam;
  AudioParam.prototype.setValueAtTime = function (value, at) {
    if (world.ear) world.ear.firstNote = Math.min(world.ear.firstNote, at);
    return setValue.call(this, value, at);
  };
}
/** Runs in the world of the extension. */
function hear() {
  const { ear } = globalThis as Listening;
  if (!ear) return null;
  const { contextTime = 0, performanceTime = 0 } = ear.context.getOutputTimestamp();
  const samples = new Float32Array(ear.out.fftSize);
  ear.out.getFloatTimeDomainData(samples);
  // The buttons have CSS transitions and animations of their own, with an earlier start.
  const scene = document
    .querySelector('dialog.oc-rank-up > div')
    ?.shadowRoot?.getAnimations()
    .find(
      (animation) =>
        !(animation instanceof CSSTransition || animation instanceof CSSAnimation) && animation.startTime !== null,
    );
  return {
    soundAfterPicture: performanceTime + (ear.firstNote - contextTime) * 1000 - Number(scene?.startTime ?? NaN),
    loudest: Math.max(...samples.map(Math.abs)),
    strikes: [...ear.voices].filter(([, voices]) => voices >= 8).map(([at]) => (at - ear.firstNote) * 1000),
  };
}
/** Runs in the page: when each part that is not on the shield is seen to lock, with 5% of its way left. */
function locksOf(): { part: string; at: number }[] {
  const root = document.querySelector('dialog.oc-rank-up > div')?.shadowRoot;
  return (root?.getAnimations() ?? []).flatMap((animation) => {
    const effect = animation.effect as KeyframeEffect | null;
    const node = effect?.target as SVGElement | null | undefined;
    const part = node?.dataset?.part ?? '';
    if (!effect || !node || !['crown', 'foot', 'wreath', 'ring'].includes(part) || node.closest('.on')) return [];
    if (!effect.getKeyframes().some((frame) => 'transform' in frame)) return [];
    const { delay = 0, duration } = effect.getTiming();
    const length = Number(duration);
    animation.pause();
    const places = Array.from({ length: 101 }, (_, i) => {
      animation.currentTime = delay + (length * i) / 100 - (i === 100 ? 0.01 : 0);
      const { a, d, e, f } = new DOMMatrix(getComputedStyle(node).transform);
      return [a * 100, d * 100, e, f];
    });
    const last = places.at(-1) ?? [];
    const away = places.map((place) => Math.hypot(...place.map((value, i) => value - (last[i] ?? 0))));
    const at = away.findIndex((way) => way <= (away[0] ?? 0) * 0.05);
    const lock = delay + (length * at) / 100;
    // The rating reaches the new rank at 2350 ms; what ends before that is the old symbol going away.
    return (away[0] ?? 0) > 0 && lock > 2350 ? [{ part, at: lock }] : [];
  });
}

/** Runs a function in the world of the extension, which has its own copy of every class of the browser. */
async function extensionWorld(context: BrowserContext, page: Page): Promise<<T>(run: () => T) => Promise<T>> {
  const session = await context.newCDPSession(page);
  let world = 0;
  session.on('Runtime.executionContextCreated', ({ context: { id, origin } }) => {
    if (origin.startsWith('chrome-extension://')) world = id;
  });
  await session.send('Runtime.enable');
  return async <T,>(run: () => T): Promise<T> => {
    const expression = `globalThis.__name ??= (inner) => inner; (${run.toString()})()`;
    const answer = await session.send('Runtime.evaluate', { expression, contextId: world, returnByValue: true });
    if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description ?? 'no answer');
    return answer.result.value as T;
  };
}

async function sound(): Promise<void> {
  const context = await launch();
  for (const step of [SPECIALIST, EXPERT, ...STEPS.slice(-1)]) {
    present = step;
    await beforePromotion(context, step);
    const page = await open(context, 'overclock-dark');
    const where = `sound, ${step.name}`;
    const inside = await extensionWorld(context, page);
    await inside(listen);
    expect(await isOpenWithin(page, OPENS_WITHIN_MS), `${where}: opens nothing`);
    await page.waitForTimeout(FULL_LENGTH_MS);
    expect((await inside(hear)) === null, `${where}: makes a sound before a press`);

    const button = page.locator(SCENE).getByRole('button', { name: 'Play with sound' });
    // On a very busy machine the sound card may not start in time. The scene then plays in silence, and says so.
    for (let tries = 0; tries < 3 && (await button.isVisible()); tries++) {
      await button.click();
      await page.waitForFunction((selector) => {
        const root = document.querySelector(`${selector} > div`)?.shadowRoot;
        return root
          ?.getAnimations()
          .some(({ playState, currentTime }) => playState === 'running' && Number(currentTime) > 2500);
      }, SCENE);
    }
    const playing = await inside(hear);
    const late = playing?.soundAfterPicture ?? NaN;
    // One frame, and the grain of the clock of the sound.
    expect(Math.abs(late) <= 25, `${where}: the sound is heard ${late.toFixed(0)} ms after the picture`);
    expect((playing?.loudest ?? 0) > 0.005, `${where}: no sound after the press`);

    // Chrome without a window never hides a tab, so the page is told what a hidden one is told.
    await inside(() => {
      Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(700);
    const hidden = (await inside(hear))?.loudest ?? NaN;
    expect(hidden === 0, `${where}: sounds at ${hidden.toFixed(3)} in a hidden tab`);
    await inside(() => Reflect.deleteProperty(document, 'hidden'));
    expect(await button.isVisible(), `${where}: no "Play with sound" after the way back to the tab`);

    for (const { part, at } of await page.evaluate(locksOf)) {
      const off = Math.min(...(playing?.strikes ?? []).map((strike) => Math.abs(strike - at)));
      expect(off <= 20, `${where}: ${part} locks at ${at.toFixed(0)} ms, ${off.toFixed(0)} ms from any strike`);
    }

    // A sound card that never starts: the scene must play all the same.
    await inside(() => {
      AudioContext.prototype.resume = () => new Promise<void>(() => undefined);
    });
    await button.click();
    await page.waitForTimeout(4000);
    const runs = (await look(page))?.running ?? 0;
    expect(runs > 0, `${where}: a sound card that does not start holds the picture back`);
    expect(await button.isVisible(), `${where}: a silent scene does not offer the sound again`);
    await page.close();
  }
}

type Bars = 'hidden' | 'overlay' | 'visible';
interface Places {
  /** The width that the page leaves at its right side, and the blocks that were followed. */
  readonly room: number;
  readonly blocks: number;
  /** The farthest that any block stood from its first place, in any frame since the scene opened. */
  moved: number;
  /** The block that moved first, by left, top and width, and after how many frames of the scene. */
  firstMove?: string;
  frames: number;
  isRunning: boolean;
}
interface Watched {
  places?: Places;
}
/** Runs in the page: compares the places of the blocks in every frame, from before the scene until `isRunning` ends. */
function followBlocks(): void {
  const names = ['.oc-bar-wrap', '#header', '#pageContent', '#sidebar', '#footer', '.oc-pc-relive'];
  const blocks = names
    .map((name) => document.querySelector(name))
    .filter((node): node is Element => (node?.getBoundingClientRect().width ?? 0) > 0);
  const follow = {
    read: () =>
      blocks.flatMap((node) => {
        const { left, top, width } = node.getBoundingClientRect();
        return [left, top, width];
      }),
    frame: () => {
      // The search opens the scene in Classic, and what the search does to the page is not judged here.
      isOpened ||= document.querySelector('dialog.oc-rank-up') !== null;
      if (isOpened) {
        places.frames++;
        const now = follow.read();
        const moves = now.map((value, at) => value - (first[at] ?? 0));
        places.moved = Math.max(places.moved, ...moves.map(Math.abs));
        const at = Math.floor(moves.findIndex((move) => Math.abs(move) >= 0.1) / 3);
        if (at >= 0)
          places.firstMove ??= `${String(blocks[at]?.className || blocks[at]?.id)} by ${moves.slice(at * 3, at * 3 + 3).join(', ')} in frame ${String(places.frames)}`;
      }
      if (places.isRunning) requestAnimationFrame(follow.frame);
    },
  };
  const first = follow.read();
  const room = innerWidth - document.documentElement.getBoundingClientRect().width;
  const places: Places = { room, blocks: blocks.length, moved: 0, frames: 0, isRunning: true };
  (globalThis as Watched).places = places;
  let isOpened = false;
  follow.frame();
}

/** A real scrollbar that takes room, whatever the system does with its own. */
function showWideScrollbar(): void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    'html { scrollbar-color: auto !important } html::-webkit-scrollbar { width: 15px; background: #888 }',
  );
  document.adoptedStyleSheets.push(sheet);
}

/** A scrollbar that lies over the page, as on a Mac without a mouse: neither it nor the room our looks keep takes width. */
function keepNoScrollbarRoom(): void {
  const sheet = new CSSStyleSheet();
  // More ids than the rule of the kit has.
  sheet.replaceSync('html:not(#_#_#_#_) { scrollbar-gutter: auto !important }');
  document.adoptedStyleSheets.push(sheet);
}

/** The page behind stands still while the scene takes the room of the scrollbar and gives it back. */
async function still(): Promise<void> {
  for (const bars of ['hidden', 'overlay', 'visible'] as const satisfies readonly Bars[]) {
    for (const width of [1536, 360]) {
      const context = await launch({ width, height: 730 }, bars === 'visible');
      if (bars === 'visible') await context.addInitScript(showWideScrollbar);
      if (bars === 'overlay') await context.addInitScript(keepNoScrollbarRoom);
      for (const theme of [...themes, 'classic']) {
        const where = `${bars} scrollbar, ${String(width)} px, ${theme}`;
        present = EXPERT;
        await beforePromotion(context, EXPERT);
        const first = await open(context, theme);
        if (theme === 'classic') await first.waitForTimeout(STAYS_SILENT_MS);
        else expect(await isOpenWithin(first, OPENS_WITHIN_MS), `${where}: opens nothing`);
        await first.close();
        const page = await open(context, theme, `/profile/${handle}`);
        // The insights take the place of a lower placeholder when their data comes, with or without the scene.
        await page.waitForFunction(() => !document.querySelector('.oc-pi-skel'), undefined, { timeout: 30_000 });
        for (const isEarly of [true, false]) {
          await page.evaluate(followBlocks);
          if (theme === 'classic') {
            await page.keyboard.press('ControlOrMeta+k');
            await page.keyboard.type('relive', { delay: 40 });
            await page.getByText('Relive your promotion').first().waitFor({ timeout: 10_000 });
            await page.keyboard.press('Enter');
          } else if (isEarly) await page.locator('.oc-pc-relive').getByRole('button').click();
          else await page.locator('.oc-pc-relive').getByRole('button').press('Enter');
          expect(await isOpenWithin(page, 10_000), `${where}: plays nothing`);
          await page.waitForTimeout(isEarly ? 1000 : FULL_LENGTH_MS);
          if (isEarly) await page.keyboard.press('Escape');
          else expect(await reachesTheRightEdge(page), `${where}: a strip at the right edge shows the page`);
          await page.keyboard.press('Escape');
          expect(await isGone(page), `${where}: Esc does not close it`);
          await page.waitForTimeout(300);
          const seen = await page.evaluate(() => {
            const { places } = globalThis as Watched;
            if (places) places.isRunning = false;
            return places;
          });
          const how = `${where}, ${isEarly ? 'left early' : 'seen to the end'}`;
          console.error(`${how}: ${JSON.stringify(seen)}`);
          expect((seen?.blocks ?? 0) >= 3 && (seen?.frames ?? 0) > 10, `${how}: too little was followed`);
          expect(
            (seen?.moved ?? 1) < 0.1,
            `${how}: a block moves by ${String(seen?.moved)} px: ${String(seen?.firstMove)}`,
          );
          if (bars !== 'hidden')
            expect(
              seen?.room === (bars === 'visible' ? 15 : 0),
              `${how}: the scrollbar takes ${String(seen?.room)} px`,
            );
        }
        await page.close();
      }
      for (const lab of openLabs.splice(0)) await lab.close();
    }
  }
}

async function sizes(): Promise<void> {
  const context = await launch();
  const longest = STEPS.find(({ name }) => name === 'international-grandmaster') ?? EXPERT;
  for (const step of [EXPERT, longest]) {
    present = step;
    await beforePromotion(context, step);
    const page = await open(context, 'overclock-dark');
    expect(await isOpenWithin(page, OPENS_WITHIN_MS), `sizes, ${step.name}: opens nothing`);
    await page.waitForTimeout(FULL_LENGTH_MS);
    for (const [width, height] of [
      [3840, 2160],
      [2560, 1440],
      [1920, 1080],
      [1366, 768],
      [1024, 500],
      [844, 390],
      [390, 844],
      [320, 568],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      const where = `${step.name} at ${String(width)}x${String(height)}`;
      await judgeRest(page, where, new RegExp(String(step.now)));
      await picture(page, `size-${step.name}-${String(width)}x${String(height)}`);
    }
    await page.setViewportSize({ width: 1536, height: 730 });
    await page.emulateMedia({ forcedColors: 'active' });
    await page.waitForTimeout(400);
    await judgeRest(page, `${step.name} in forced colours`, new RegExp(String(step.now)));
    await picture(page, `forced-${step.name}`);
    await page.close();
  }
}

async function ranks(): Promise<void> {
  const context = await launch();
  for (const step of STEPS) {
    for (const theme of themes) {
      present = step;
      await beforePromotion(context, step);
      const page = await open(context, theme);
      const where = `${step.name}, ${theme}`;
      expect(await isOpenWithin(page, OPENS_WITHIN_MS), `${where}: opens nothing`);
      await page.waitForTimeout(FULL_LENGTH_MS + 800);
      await judgeRest(page, where, new RegExp(String(step.now)));
      await picture(page, `rank-${step.name}-${theme}`);
      await page.close();
    }
  }
}

interface Drawing {
  drawnWords?: string[];
}
/** Runs in the world of the extension: notes every text that is drawn on a canvas, for a card is only a picture. */
function noteDrawnWords(): void {
  const words: string[] = [];
  (globalThis as Drawing).drawnWords = words;
  const { prototype } = CanvasRenderingContext2D;
  const fillText = Reflect.get(prototype, 'fillText') as CanvasRenderingContext2D['fillText'];
  prototype.fillText = function (text, ...place) {
    words.push(text);
    fillText.call(this, text, ...place);
  };
}

/** Several rounds between two visits: the way goes from before the rank to the rating of today. */
async function rounds(): Promise<void> {
  const context = await launch();
  const cases = [
    {
      step: { name: 'pupil', best: 0, was: 1190, now: 1390, ratings: [1190, 1410, 1390] },
      score: '11901390+200',
      gone: '1410',
      contest: '',
    },
    {
      step: { name: 'specialist', best: 0, was: 1210, now: 1410, ratings: [1190, 1210, 1410] },
      score: '12101410+200',
      gone: '1190',
      contest: 'Example Round 1700000000',
    },
  ];
  for (const { step, score, gone, contest } of cases) {
    const where = `ratings ${step.ratings.join(', ')}`;
    present = step;
    await beforePromotion(context, step);
    const page = await open(context, 'overclock-dark');
    const isShown = await isOpenWithin(page, OPENS_WITHIN_MS);
    expect(isShown, `${where}: opens nothing`);
    if (!isShown) {
      await page.close();
      continue;
    }
    await page.waitForTimeout(FULL_LENGTH_MS);
    await judgeRest(page, where, new RegExp(`${step.name}.*${String(step.now)}`, 'i'));
    const words = (await look(page))?.words ?? '';
    expect(words.includes(score) && !words.includes(gone), `${where}: the moment shows "${words}"`);
    await picture(page, `rounds-${step.name}-moment`);

    const noted = (await storedRecord(context))?.last?.contest;
    expect(noted === contest, `${where}: the card gets the contest "${String(noted)}"`);
    const inside = await extensionWorld(context, page);
    await inside(noteDrawnWords);
    await page.locator(SCENE).getByRole('button', { name: 'Share', exact: true }).click();
    await page.waitForFunction(
      () => {
        const cards = [...document.querySelectorAll<HTMLCanvasElement>('dialog.oc-share canvas')].filter(
          (canvas) => canvas.checkVisibility() && !canvas.closest('button:disabled'),
        );
        return cards.length > 1 && cards.every((canvas) => canvas.width !== 300);
      },
      undefined,
      { timeout: OPENS_WITHIN_MS },
    );
    const drawn = (await inside(() => (globalThis as Drawing).drawnWords ?? [])).join(' | ');
    expect(drawn.includes(String(step.now)) && !drawn.includes(gone), `${where}: the cards show "${drawn}"`);
    // No poster of today writes the contest, and one that does may only name the round that brought the rank.
    expect(contest !== '' || !drawn.includes('Example Round'), `${where}: a card names a contest: "${drawn}"`);
    const text = await page.getByRole('textbox', { name: 'Text to go with it' }).inputValue();
    expect(
      text.toLowerCase().includes(step.name) && text.includes(`My rating: ${String(step.now)}.`),
      `${where}: the text to post is "${text}"`,
    );
    await picture(page, `rounds-${step.name}-card`);
    await page.close();
  }
}

/** The rows of the window that only this part of the scene fills. */
async function rowsOf(page: Page, part: string): Promise<{ top: number; bottom: number }> {
  await page.evaluate(
    ([scene, selector]) => {
      const root = document.querySelector(`${scene ?? ''} > div`)?.shadowRoot;
      const sheet = root?.querySelector('#only') ?? root?.appendChild(document.createElement('style'));
      if (!sheet) return;
      sheet.id = 'only';
      sheet.textContent = `.oc-moment { background: #0f0 !important } .oc-moment * { visibility: hidden !important }
        .oc-moment ${selector ?? ''}, .oc-moment ${selector ?? ''} * { visibility: visible !important }`;
    },
    [SCENE, part],
  );
  const { width, height, data } = PNG.sync.read(await page.screenshot());
  const isFilled = (y: number): boolean => {
    for (let at = y * width * 4; at < (y + 1) * width * 4; at += 4)
      if ((data[at] ?? 0) > 90 || (data[at + 1] ?? 0) < 165 || (data[at + 2] ?? 0) > 90) return true;
    return false;
  };
  const filled = Array.from({ length: height }, (_, y) => y).filter(isFilled);
  return { top: filled[0] ?? height, bottom: filled.at(-1) ?? 0 };
}

/** A stripe, the laurel and the ring come from below, over the place of the large number, and must not touch it. */
async function air(): Promise<void> {
  const context = await launch({ width: 390, height: 844 });
  const fromBelow = ['specialist', 'international-master', 'international-grandmaster', 'legendary-grandmaster'];
  for (const step of STEPS.filter(({ name }) => fromBelow.includes(name))) {
    for (const theme of themes) {
      present = step;
      await beforePromotion(context, step);
      const page = await open(context, theme);
      const where = `${step.name}, ${theme}`;
      expect(await isOpenWithin(page, OPENS_WITHIN_MS), `air, ${where}: opens nothing`);
      await page.waitForTimeout(FULL_LENGTH_MS + 800);
      let least = Infinity;
      // The rating reaches the new rank at 2350, and the number flies away after 480 or more.
      for (let ms = 2430; ms <= 2830; ms += 80) {
        await page.evaluate(
          ([scene, time]) => {
            for (const animation of document.querySelector(`${String(scene)} > div`)?.shadowRoot?.getAnimations() ??
              []) {
              animation.pause();
              animation.currentTime = Number(time);
            }
          },
          [SCENE, ms] as const,
        );
        const symbol = await rowsOf(page, '.sym');
        const number = await rowsOf(page, '.words > .count');
        least = Math.min(least, number.top - symbol.bottom - 1);
      }
      expect(least >= 12, `${where}: ${String(least)} px between the symbol and the large number`);
      await page.close();
    }
  }
}

for (const [name, run] of Object.entries({
  moment,
  calm,
  tabs,
  round,
  classic,
  replay,
  sound,
  still,
  sizes,
  air,
  ranks,
  rounds,
})) {
  if (!isWanted(name)) continue;
  await run().catch((error: unknown) => {
    expect(false, `${name}: ${String(error)}`);
  });
  for (const lab of openLabs.splice(0)) await lab.close();
  console.error(`${name} done, ${String(faults.length)} faults so far`);
}
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
