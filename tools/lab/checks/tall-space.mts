/**
 * The room to read on a laptop (D275): the top bar scrolls away with a short page and stays on a tall one, except on a
 * problem, where it always leaves (D311, the check reading-space.mts has more of it). Opens the
 * important pages in the window sizes of a 15.6 inch laptop and fails when the bar stands over the content of a scrolled
 * short page, when the content starts lower or fewer rows fit than the limits below, when a tall page loses its bar,
 * when anything moves as a window passes the limit, and when a way back to the bar does not work: focus, an open menu,
 * My practice, the setting, and the up button with the count of the bell. A real full screen and a real browser zoom in
 * the middle of a page may not move the text, and a link to a place, an announcement and the clock of a running contest
 * must stand in view without the bar. In a new profile that clock line stands before Codeforces has answered with the
 * length of the contest, and fills to its share after the answer. Prints the numbers of every page.
 *
 * pnpm exec tsx tools/lab/checks/tall-space.mts <lab build> [--themes overclock-dark,overclock-light] [--pages <names>]
 *   [--every-theme]
 */
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { themesOfKind } from '../../../src/themes/themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { withRoundRunning } from '../derived-round';
import { labOrigin } from '../paths';

/** The page of a maximized window: a screen of 1080 px at 125 and 150 percent, and one of 1366 x 768. */
const LAPTOPS = [
  [1536, 730],
  [1366, 634],
  [1280, 586],
] as const;
/** A maximized window on Linux with the same panel at 100 percent: the bar leaves, the rows keep their places. */
const FULL_HD = [1920, 962] as const;
const TALL = [1536, 1010] as const;
const LIMIT_PX = 1000;
const TIGHT_PX = 880;
const CONTEST = 2294;
const CONTEST_PROBLEM = `/contest/${String(CONTEST)}/problem/A`;

interface JudgedPage {
  readonly path: string;
  /** The first useful thing of the page, and how low it may start on a laptop. */
  readonly first: string;
  readonly startsBy: number;
  /** Rows that must be whole in the window at 1536 x 730, as the page opens and after a scroll to the first one. */
  readonly rows?: readonly [selector: string, atTop: number, reading: number];
  readonly running?: boolean;
  /** Its bar leaves in a tall window too (D311). */
  readonly isProblem?: boolean;
}

const TEXT = '.problem-statement > div:not(.header) p';
const STANDINGS_ROW = 'table.standings tr[participantid]';
const CONTEST_ROW = '.contestList .datatable tr[data-contestid]';
const PAGES: Readonly<Record<string, JudgedPage>> = {
  problem: { path: '/problemset/problem/2296/J', first: TEXT, startsBy: 240, isProblem: true },
  desk: { path: '/problemset/problem/2296/J#oc-layout=desk', first: TEXT, startsBy: 240, isProblem: true },
  bench: { path: '/problemset/problem/2296/J#oc-layout=bench', first: TEXT, startsBy: 240, isProblem: true },
  'contest-problem': { path: CONTEST_PROBLEM, first: TEXT, startsBy: 240, running: true, isProblem: true },
  contest: {
    path: `/contest/${String(CONTEST)}`,
    first: 'table.problems tr:nth-child(2)',
    startsBy: 155,
    running: true,
  },
  standings: {
    path: `/contest/${String(CONTEST)}/standings`,
    first: STANDINGS_ROW,
    startsBy: 325,
    rows: [STANDINGS_ROW, 10, 18],
    running: true,
  },
  profile: { path: '/profile/oc_lab_master', first: '.oc-profile-card, .userbox .main-info', startsBy: 145 },
  contests: { path: '/contests', first: CONTEST_ROW, startsBy: 455, rows: [CONTEST_ROW, 3, 7] },
  blog: { path: '/blog/entry/159436', first: '.topic .content p', startsBy: 310 },
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    themes: { type: 'string', default: 'overclock-dark,overclock-light' },
    pages: { type: 'string', default: Object.keys(PAGES).join(',') },
    'every-theme': { type: 'boolean', default: false },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: LAPTOPS[0][0], height: LAPTOPS[0][1] },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
await lab.context.addInitScript('globalThis.__name = (f) => f');
const faults: string[] = [];

async function open(
  { path, running }: Pick<JudgedPage, 'path' | 'running'>,
  theme: string,
  context = lab.context,
): Promise<Page> {
  // The catalog of the lab knows this round as finished, so the clock comes from a problem of it, opened before
  const { page } = await openLabPage(context, running ? CONTEST_PROBLEM : path, theme, async (tab) => {
    if (!running) return;
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin() && (url.pathname === path || url.pathname === CONTEST_PROBLEM),
      async (route) => {
        const answer = await route.fetch();
        return route.fulfill({ response: answer, body: withRoundRunning(await answer.text(), CONTEST) });
      },
    );
  });
  if (running && path !== CONTEST_PROBLEM) {
    await page.goto(`${labOrigin()}${path}`);
    await page.waitForTimeout(1500);
  }
  return page;
}

const resize = async (page: Page, [width, height]: readonly [number, number]): Promise<void> => {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(400);
};
/** The rows over the content are decided as a page opens, so each size needs a new load. */
const openAt = async (page: Page, size: readonly [number, number]): Promise<void> => {
  await resize(page, size);
  await page.reload();
  await page.waitForSelector('header.oc-bar');
  await page.waitForTimeout(1200);
};
const scrollTo = async (page: Page, y: number): Promise<void> => {
  await page.evaluate((top) => {
    window.scrollTo(0, top);
  }, y);
  await page.waitForTimeout(150);
};
const barBox = (page: Page): Promise<{ top: number; bottom: number }> =>
  page.evaluate(() => {
    const box = document.querySelector('header.oc-bar')?.getBoundingClientRect();
    return { top: Math.round(box?.top ?? NaN), bottom: Math.round(box?.bottom ?? NaN) };
  });
/** Rows of `selector` that are whole in the window and not under the bar. */
const wholeRows = (page: Page, selector: string): Promise<number> =>
  page.evaluate((rows) => {
    const under = Math.max(0, document.querySelector('header.oc-bar')?.getBoundingClientRect().bottom ?? 0);
    return [...document.querySelectorAll(rows)].filter((row) => {
      const box = row.getBoundingClientRect();
      return box.height > 0 && box.top >= under && box.bottom <= innerHeight;
    }).length;
  }, selector);

const placeOf = (page: Page, selector: string): Promise<number> =>
  page.evaluate((s) => Math.round(document.querySelector(s)?.getBoundingClientRect().top ?? NaN), selector);

/** A page a little longer than its window cannot scroll its bar away. */
const isAtItsEnd = (page: Page): Promise<boolean> =>
  page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 1);

async function judge(name: string, theme: string): Promise<void> {
  const target = PAGES[name];
  if (!target) throw new Error(`No page ${name}`);
  const page = await open(target, theme);
  const say = (where: string, fault: string): void => void faults.push(`${name} ${theme} ${where}: ${fault}`);
  for (const size of [...LAPTOPS, FULL_HD]) {
    const where = size.join('x');
    await openAt(page, size);
    await scrollTo(page, 0);
    const first = await page.evaluate(
      (selector) => Math.round(document.querySelector(selector)?.getBoundingClientRect().top ?? NaN),
      target.first,
    );
    if (size !== FULL_HD && !(first <= target.startsBy))
      say(where, `the content starts at ${String(first)} px, over the limit of ${String(target.startsBy)}`);
    if ((await barBox(page)).top !== 8) say(where, 'the bar is not at its place as the page opens');
    const atTop = target.rows && (await wholeRows(page, target.rows[0]));
    // The first row in the first line of the window, as a person reads a table
    await scrollTo(page, target.rows ? first : 320);
    const bar = await barBox(page);
    if (!(bar.bottom <= 0) && !(await isAtItsEnd(page)))
      say(where, `the bar covers ${String(bar.bottom)} px of a page that is being read`);
    const reading = target.rows && (await wholeRows(page, target.rows[0]));
    if (size === LAPTOPS[0] && target.rows) {
      if ((atTop ?? 0) < target.rows[1]) say(where, `${String(atTop)} rows as the page opens`);
      if ((reading ?? 0) < target.rows[2]) say(where, `${String(reading)} rows after a scroll`);
    }
    if (target.running && !(await page.locator('.oc-contest-line').first().isVisible()))
      say(where, 'the line of the running contest is away');
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) say(where, 'scrolls sideways');
    console.log(JSON.stringify({ page: name, theme, size: where, first, bar: bar.bottom, atTop, reading }));
  }
  await resize(page, [TALL[0], LIMIT_PX - 5]);
  // No lower than the taller window can scroll, or its end of the page would move the text and not the bar
  const reach = await page.evaluate((height) => document.documentElement.scrollHeight - height, TALL[1]);
  await scrollTo(page, Math.max(0, Math.min(320, reach)));
  const start = await placeOf(page, target.first);
  for (const height of [TIGHT_PX - 5, LIMIT_PX - 5, TALL[1]]) {
    await resize(page, [TALL[0], height]);
    const place = await placeOf(page, target.first);
    if (place !== start) say(`at ${String(height)} px`, `the content moves from ${String(start)} to ${String(place)}`);
  }
  const tallBar = await barBox(page);
  if (!target.isProblem && tallBar.top !== 8) say(TALL.join('x'), 'a tall page loses its bar');
  if (target.isProblem && tallBar.bottom > 0 && !(await isAtItsEnd(page)))
    say(TALL.join('x'), 'the bar covers a problem that is being read');
  await page.close();
}

/** Every way back to the bar from the middle of a page, and what opens over the page there. */
async function judgeWaysBack(theme: string): Promise<void> {
  const say = (fault: string): void => void faults.push(`ways back ${theme}: ${fault}`);
  const page = await open({ path: '/problemset' }, theme);
  await resize(page, LAPTOPS[0]);
  await scrollTo(page, 600);
  await page.keyboard.press('/');
  await page.waitForTimeout(400);
  if (!(await page.locator('.oc-palette').first().isVisible())) say('the key / opens no search');
  if ((await page.evaluate(() => scrollY)) !== 600) say('the search moves the page');
  await page.keyboard.press('Escape');

  if (!(await page.locator('.button-up').isVisible())) say('no up button in the middle of a page');
  await page.evaluate(() => {
    const count = document.querySelector('.oc-bar .header-bell__count');
    if (count) count.textContent = '3';
  });
  await page.waitForTimeout(50);
  const up = page.locator('.button-up');
  if ((await up.getAttribute('data-oc-unread')) !== '3') say('the up button does not show the count of the bell');
  if (await up.evaluate((button) => getComputedStyle(button).opacity !== '1'))
    say('the count on the up button is faded');
  if (!(await up.getAttribute('aria-label'))?.includes('3 unread')) say('the name of the up button has no count');

  // Codeforces offers the button only from 1200 px on; a window made narrower has no free margin for it.
  for (const [width, isOffered] of [
    [1200, true],
    [1199, false],
    [390, false],
    [1366, true],
  ] as const) {
    await resize(page, [width, LAPTOPS[0][1]]);
    await scrollTo(page, 600);
    await page.waitForTimeout(600);
    if ((await up.isVisible()) !== isOffered)
      say(`the up button ${isOffered ? 'is missing' : 'covers the page'} at ${String(width)} px`);
  }
  await resize(page, LAPTOPS[0]);

  await page.evaluate(() => {
    document.querySelector<HTMLElement>('.oc-bar .oc-jump')?.focus();
  });
  await page.waitForTimeout(300);
  if (!((await barBox(page)).top >= 0)) say('the focus is on a control of the bar that nobody sees');
  await scrollTo(page, 0);
  await page.locator('.oc-bar .oc-account').click();
  await page.waitForTimeout(200);
  await scrollTo(page, 400);
  if (await page.locator('.oc-bar .oc-account[aria-expanded="true"]').count())
    say('an open menu stays without its bar');

  await scrollTo(page, 600);
  await page.evaluate(() => {
    location.hash = 'oc-practice';
  });
  await page.waitForTimeout(1000);
  if (await page.locator('.oc-practice').count()) {
    if ((await barBox(page)).top !== 8) say('My practice opens without the bar');
  } else say('My practice does not open');
  await page.close();

  for (const [sticky, size, wanted] of [
    ['always', LAPTOPS[0], true],
    ['never', TALL, false],
  ] as const) {
    const pinned = await open({ path: `/problemset#oc-bar=dock,sticky=${sticky}` }, theme);
    await resize(pinned, size);
    await scrollTo(pinned, 600);
    if (((await barBox(pinned)).top === 8) !== wanted) say(`the setting "${sticky}" does nothing`);
    await pinned.close();
  }
}

interface WorkerChrome {
  tabs: {
    query(filter: object): Promise<{ id?: number; windowId: number }[]>;
    setZoom(tab: number, zoom: number): Promise<void>;
  };
  windows: { update(id: number, change: object): Promise<unknown> };
}

/** Calls the browser's own window and tab functions for the tab of the lab, from the worker of the extension. */
async function inBrowser(change: { zoom?: number; state?: 'fullscreen' | 'normal' }): Promise<void> {
  const worker = lab.context.serviceWorkers()[0];
  if (!worker) throw new Error('the extension has no worker');
  await worker.evaluate(async ({ zoom, state }) => {
    const { chrome } = globalThis as unknown as { chrome: WorkerChrome };
    const [tab] = await chrome.tabs.query({ active: true, url: 'http://127.0.0.1/*' });
    if (tab?.id === undefined) throw new Error('no lab tab');
    if (zoom) await chrome.tabs.setZoom(tab.id, zoom);
    if (state) await chrome.windows.update(tab.windowId, { state });
  }, change);
}

/**
 * Runs alone, because the full screen and the zoom belong to the window and to the site. The text at the top of the
 * window keeps its place, and Chrome reports no layout shift, while the rule of the bar changes under the reader.
 */
async function judgeWindow(theme: string): Promise<void> {
  const contest = { path: `/contest/${String(CONTEST)}/standings`, running: true };
  const page = await open(contest, theme);
  await page.bringToFront();
  const say = (fault: string): void => void faults.push(`window ${theme}: ${fault}`);
  await resize(page, [1920, 1080]);
  await scrollTo(page, 500);
  await page.evaluate(() => {
    const seen = globalThis as unknown as { shifts: number };
    seen.shifts = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; sources: { node?: Element }[] }[])
        // The up button of Codeforces keeps its place at the lower edge of a window that changes
        if (!entry.sources.every(({ node }) => node?.classList.contains('button-up'))) seen.shifts += entry.value;
    }).observe({ type: 'layout-shift' });
  });
  const start = await placeOf(page, STANDINGS_ROW);
  if ((await barBox(page)).top !== 8) say('a tall window has no bar');
  for (const state of ['fullscreen', 'normal'] as const) {
    await inBrowser({ state });
    await page.waitForTimeout(500);
    const isFull = await page.evaluate(() => matchMedia('(display-mode: fullscreen)').matches);
    if (isFull !== (state === 'fullscreen')) say(`the window did not become ${state}`);
    const place = await placeOf(page, STANDINGS_ROW);
    if (place !== start) say(`${state} moves the text from ${String(start)} to ${String(place)}`);
    if (((await barBox(page)).top === 8) === isFull) say(`${state} has the bar of the other state`);
  }
  for (const size of [TALL, LAPTOPS[0], TALL, LAPTOPS[0]]) {
    await page.setViewportSize({ width: 1920, height: size[1] });
    for (const y of [560, 420, 300, 40, 0, 400]) await scrollTo(page, y);
  }
  const shifts = await page.evaluate(() => (globalThis as unknown as { shifts: number }).shifts);
  if (shifts > 0) say(`layout shift ${shifts.toFixed(4)} as the bar leaves and comes back`);

  for (const zoom of [0.8, 1.1, 1.25, 1]) {
    await inBrowser({ zoom });
    await page.waitForTimeout(500);
    const height = await page.evaluate(() => innerHeight);
    await scrollTo(page, 0);
    if ((await barBox(page)).top !== 8) say(`at zoom ${String(zoom)} the bar is not at its place`);
    await scrollTo(page, 400);
    if ((await barBox(page)).bottom <= 0 !== height < LIMIT_PX) say(`zoom ${String(zoom)} breaks the rule`);
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
      say(`zoom ${String(zoom)} scrolls sideways`);
    console.log(JSON.stringify({ zoom, theme, height, bar: (await barBox(page)).bottom }));
  }

  for (const [call, selector] of [
    [`Codeforces.alert('Announcement: the statement of problem B has changed.', () => {})`, '#facebox .popup'],
    [`Codeforces.showMessage('Announcement: the round is 10 minutes longer.')`, '#jGrowl .jGrowl-notification'],
  ] as const) {
    await page.evaluate(call);
    await page.waitForTimeout(900);
    const box = await page.locator(selector).last().boundingBox();
    if (!box || box.y < 0 || box.y + box.height > LAPTOPS[0][1]) say(`${selector} is not whole in a scrolled window`);
    await page
      .locator('#facebox a.close')
      .click({ timeout: 1000 })
      .catch(() => undefined);
    await page.waitForTimeout(400);
  }
  const line = await page.locator('.oc-contest-line').first().boundingBox();
  if (line?.y !== 0) say('the clock line of the contest is not at the top of a scrolled page');
  await page.close();

  const post = await open({ path: '/blog/entry/159436' }, theme);
  await resize(post, LAPTOPS[0]);
  const top = await post.evaluate(async () => {
    const comments = document.querySelectorAll<HTMLElement>('.comments [commentid], .comment[id^="comment-"]');
    const target = comments[Math.min(5, comments.length - 1)];
    if (!target) return null;
    target.id ||= 'oc-lab-place';
    location.hash = target.id;
    await new Promise((done) => setTimeout(done, 700));
    return Math.round(target.getBoundingClientRect().top);
  });
  if (top === null || top < 0 || top > 120) say(`a link to a comment puts it at ${String(top)} px`);
  await post.close();
}

/** The first page of a running contest in a new profile, while the list of contests is still on its way. */
async function judgeFirstClock(build: string): Promise<void> {
  const fresh = await launchLab({
    build,
    viewport: { width: LAPTOPS[0][0], height: LAPTOPS[0][1] },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    await fresh.context.addInitScript('globalThis.__name = (f) => f');
    let answerNow = (): void => undefined;
    const answered = new Promise<void>((resolve) => (answerNow = resolve));
    let held = 0;
    await fresh.context.route('**/api/contest.list*', async (route) => {
      held++;
      await answered;
      await route.fallback();
    });
    const page = await open({ path: CONTEST_PROBLEM, running: true }, 'overclock-dark', fresh.context);
    await openAt(page, LAPTOPS[0]);
    const line = page.locator('.oc-contest-line');
    const atOnce = await line.isVisible();
    if (!held) faults.push('first clock: nothing asked for the list of contests, so this judges nothing');
    if (!atOnce) faults.push('first clock: the line waits for the list of contests');
    answerNow();
    const share = page.locator('.oc-contest-line[aria-valuenow]:not([data-oc-length-unknown])');
    const filled = await share.waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false,
    );
    if (!filled) faults.push('first clock: the line does not show the share after the answer');
    console.log(JSON.stringify({ firstClock: { held, atOnce, filled } }));
  } finally {
    await fresh.close();
  }
}

type Job = () => Promise<void>;
const jobs: Job[] = values.themes
  .split(',')
  .flatMap((theme) => [
    ...values.pages.split(',').map((name) => (): Promise<void> => judge(name, theme)),
    (): Promise<void> => judgeWaysBack(theme),
  ]);
if (values['every-theme'])
  for (const { id } of [...themesOfKind('dark'), ...themesOfKind('light')])
    jobs.push(
      () => judge('contest-problem', id),
      () => judge('standings', id),
    );
async function work(): Promise<void> {
  for (let job = jobs.shift(); job; job = jobs.shift())
    await job().catch((error: unknown) => faults.push(String(error).slice(0, 300)));
}
await Promise.all([work(), work(), work(), work()]);
for (const theme of values.themes.split(','))
  await judgeWindow(theme).catch((error: unknown) => faults.push(String(error).slice(0, 300)));
await lab.close();
await judgeFirstClock(build).catch((error: unknown) => faults.push(String(error).slice(0, 300)));
for (const fault of faults) console.error(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, faults: faults.length }));
if (faults.length) process.exitCode = 1;
