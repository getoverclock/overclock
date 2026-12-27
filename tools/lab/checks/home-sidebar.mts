/**
 * Checks the aside of home (D219) with default settings in a fresh profile, in Dark and Light and at three widths: the
 * order of the boxes, one gap between them with no line, the width of the column, the contest card with one primary
 * button, and the table of recent actions, whose rows are all 54 px high with their icons and times in columns. The API
 * answer that fills the times must move nothing, a failed one must leave the columns empty, and no page but home, and
 * no page in Classic, may ask for it. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/home-sidebar.mts <lab build> [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { LAB_HANDLE, type LabContest, recentActionsAnswer, withHomeAside } from '../derived-home';
import { labOrigin } from '../paths';

const THEMES = ['overclock-dark', 'overclock-light'];
/** Width of the aside by width of the window. Under 1240 px the posts need the room. */
const WIDTHS: readonly (readonly [window: number, aside: number])[] = [
  [1440, 336],
  [1280, 336],
  [1024, 296],
];
const ORDER = ['Contests', 'search', 'Streams', 'Recent actions', 'Top rated', 'Top contributors'];
const GAP = 32;
const SEARCH_GAP = 16;
const ROW = 54;
const LATER_CONTEST = 65;
const MARK_COLUMN = 28;
/** Posts fill the main column up to this width (D236). */
const MOST_POST_WIDTH = 880;
const TOLERANCE_PX = 0.5;
/** Posts with new comments in the answer of the API. */
const FRESH = 3;
const DAY_MS = 86_400_000;

const CONTESTS: readonly LabContest[] = [
  { id: 9101, name: 'Codeforces Round 1187 (Div. 2)', time: '05:42:18', hasRegister: true },
  { id: 9102, name: 'Educational Codeforces Round 231 [Rated for Div. 2]', time: ['2 days', '51:05:00'] },
  {
    id: 9103,
    name: 'Harbor Lights Cup 2031, Final Round, Online Mirror',
    time: ['3 days', '92:05:00'],
    hasRegister: true,
  },
];

const CHALLENGE: LabContest = {
  id: 9100,
  name: 'Harbor Lights Challenge 2031',
  phase: 'Contest is running',
  time: ['4 days', '99:10:00'],
};

const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

const faults: string[] = [];
let judged = 0;
function report(where: string, found: readonly string[]): void {
  judged++;
  for (const fault of found) faults.push(`${where}: ${fault}`);
}

/** As text, because tsx adds a helper to a named function that the page does not have. */
const PLACES = `[...document.querySelectorAll('#sidebar *')].filter((part) => part.checkVisibility() && !part.matches('.oc-aside-action__new, .oc-aside-action__time, .oc-aside-contest__act *, .oc-aside-contest__line *'))
  .map((part) => { const at = part.getBoundingClientRect(); return [part.className || part.localName, at.left, at.top + scrollY, at.width, at.height].join(' '); })`;

interface Look {
  readonly aside: { readonly left: number; readonly right: number; readonly width: number } | null;
  readonly posts: number;
  readonly column: number;
  readonly sideways: number;
  readonly parts: readonly {
    readonly name: string;
    readonly top: number;
    readonly bottom: number;
    readonly title: number;
    readonly line: number;
  }[];
  readonly rows: readonly {
    readonly height: number;
    readonly icon: number;
    readonly text: number;
    readonly lines: number;
    readonly tip: boolean;
    readonly timeRight: number;
    readonly countRight: number;
    readonly time: string;
    readonly count: string;
  }[];
  readonly names: readonly number[];
  readonly contests: readonly number[];
  readonly primary: readonly string[];
}

const LOOK = `(() => {
  const seen = (part) => part && part.checkVisibility({ visibilityProperty: true }) && part.getBoundingClientRect().width > 0;
  const aside = document.querySelector('#sidebar').getBoundingClientRect();
  const at = (part) => part ? part.getBoundingClientRect() : { left: NaN, right: NaN, top: NaN, bottom: NaN, height: NaN };
  const parts = [...document.querySelectorAll('#sidebar > .sidebox, #sidebar > .oc-post-search')].filter(seen).map((part) => ({
    name: part.matches('.oc-post-search') ? 'search' : (part.querySelector('.caption')?.firstChild?.textContent ?? '').replace('\\u2192', '').trim(),
    top: at(part).top, bottom: at(part).bottom,
    title: at(part.querySelector(':scope > .caption')).top,
    line: parseFloat(getComputedStyle(part).borderTopWidth),
  })).sort((a, b) => a.top - b.top);
  const rows = [...document.querySelectorAll('#sidebar .recent-actions li > div')].filter(seen).map((row) => {
    const title = row.querySelector(':scope > a[href^="/blog/entry/"]');
    const cell = (name) => row.querySelector('.oc-aside-action__' + name);
    return {
      height: at(row).height, icon: at(row.querySelector('svg, .oc-ico')).left, text: at(title).left,
      lines: title ? Math.round(at(title).height / parseFloat(getComputedStyle(title).lineHeight)) : 0,
      tip: Boolean(title && title.title === title.textContent.trim()),
      timeRight: at(cell('time')).right, countRight: at(cell('new')).right,
      time: cell('time')?.textContent ?? '', count: cell('new')?.textContent ?? '',
    };
  });
  const probe = document.querySelector('#sidebar').appendChild(document.createElement('i'));
  probe.style.background = 'var(--oc-button-primary-background)';
  const primary = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const card = document.querySelector('#sidebar [data-oc-aside-block="pay-attention"]');
  return {
    aside: { left: aside.left, right: aside.right, width: aside.width },
    posts: at(document.querySelector('#pageContent .topic')).width,
    column: at(document.querySelector('#pageContent')).width,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    parts, rows,
    names: [...document.querySelectorAll('#sidebar .top-contributed .rated-user, #sidebar ._StreamsSidebarFrame_name a')].filter(seen).map((name) => at(name).left),
    contests: [...(card?.querySelectorAll('[data-oc-aside-contest]') ?? [])].map((row) => at(row).height),
    primary: [...(card?.querySelectorAll('a, button') ?? [])].filter((part) => seen(part) && getComputedStyle(part).backgroundColor === primary).map((part) => part.textContent.trim()),
  };
})()`;

const isAt = (value: number, wanted: number): boolean => Math.abs(value - wanted) <= TOLERANCE_PX;
const px = (values: readonly number[]): string =>
  [...new Set(values.map((value) => Math.round(value * 10) / 10))].join(', ');

function faultsOf(
  look: Look,
  wanted: { aside: number; hasStreams: boolean; rows: number; answered: boolean },
): string[] {
  const { aside, posts, column, parts, rows, names, contests, primary } = look;
  if (!aside) return ['no aside'];
  const found: string[] = [];
  if (!isAt(aside.width, wanted.aside))
    found.push(`the aside is ${String(aside.width)} px wide, not ${String(wanted.aside)}`);
  const postWidth = Math.min(MOST_POST_WIDTH, column);
  if (!isAt(posts, postWidth)) found.push(`the posts are ${String(posts)} px wide, not ${String(postWidth)}`);
  if (look.sideways > 0) found.push(`the page scrolls sideways by ${String(look.sideways)} px`);

  const order = parts.map(({ name }) => name).join(', ');
  const asked = ORDER.filter((name) => wanted.hasStreams || name !== 'Streams').join(', ');
  if (order !== asked) found.push(`the order is ${order}`);
  for (const [n, part] of parts.entries()) {
    if (part.line > 0) found.push(`a line stands over "${part.name}"`);
    const above = parts[n - 1];
    if (!above) continue;
    const isSearch = part.name === 'search';
    const gap = (isSearch ? part.top : part.title) - above.bottom;
    if (!isAt(gap, isSearch ? SEARCH_GAP : GAP))
      found.push(`${String(Math.round(gap * 10) / 10)} px over "${part.name}"`);
  }

  if (rows.length !== wanted.rows) found.push(`${String(rows.length)} recent actions show, not ${String(wanted.rows)}`);
  if (rows.some(({ height }) => !isAt(height, ROW)))
    found.push(`the rows are ${px(rows.map(({ height }) => height))} px high`);
  if (rows.some(({ icon }) => !isAt(icon, aside.left)))
    found.push(`the icons start at ${px(rows.map(({ icon }) => icon - aside.left))} px`);
  if (rows.some(({ lines }) => lines !== 1)) found.push('a title has more than one line');
  if (rows.some(({ tip }) => !tip)) found.push('a title does not show in full on hover');
  if (rows.some(({ timeRight }) => !isAt(timeRight, aside.right))) found.push('a time does not end at the right edge');
  if (new Set(rows.map(({ countRight }) => Math.round(countRight))).size > 1)
    found.push('the counts end at different places');
  const texts = [...rows.map(({ text }) => text), ...names];
  if (texts.some((left) => !isAt(left, aside.left + MARK_COLUMN)))
    found.push(`the lists start at ${px(texts.map((left) => left - aside.left))} px`);
  const times = rows.filter(({ time }) => time).length;
  const counts = rows.filter(({ count }) => count === '2 new').length;
  if (wanted.answered && (times !== rows.length || counts !== FRESH))
    found.push(`${String(times)} rows have a time and ${String(counts)} have new comments`);
  if (!wanted.answered && (times || counts)) found.push('a row has a time or a count without an answer');

  if (primary.length !== 1)
    found.push(`the contests have ${String(primary.length)} primary buttons: ${primary.join(', ')}`);
  if (contests.length !== CONTESTS.length || contests.slice(1).some((height) => !isAt(height, LATER_CONTEST)))
    found.push(`the contests are ${contests.join(', ')} px high`);
  return found;
}

interface Answer {
  /** How the API answers, or that no request may come. */
  readonly api: 'ok' | 'failed' | 'never';
  readonly edit?: (html: string) => string;
}
let calls = 0;

/** Opens a page and holds the answer of the API until the page rests. `moved` names what the answer moved. */
async function open(
  context: BrowserContext,
  path: string,
  theme: string,
  { api, edit }: Answer,
): Promise<{ page: Page; moved: string[]; errors: readonly string[] }> {
  let before: string[] = [];
  const { page, pageErrors } = await openLabPage(context, path, theme, async (tab) => {
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.addInitScript(
      ({ handle }) => {
        localStorage.setItem('oc-own-rating', `${handle}:1700`);
        localStorage.setItem('oc-registered-contests', `${handle}:9102`);
      },
      { handle: LAB_HANDLE },
    );
    await tab.route(
      (url) => url.origin === labOrigin(),
      async (route) => {
        const request = route.request();
        if (new URL(request.url()).pathname === '/api/recentActions') {
          calls++;
          await tab.waitForLoadState('load');
          await tab.evaluate('document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 1500)))');
          before = await tab.evaluate<string[]>(PLACES);
          return route.fulfill({
            contentType: 'application/json',
            body: api === 'ok' ? recentActionsAnswer(Date.now(), FRESH) : '{"status":"FAILED","comment":"not allowed"}',
          });
        }
        if (!edit || request.resourceType() !== 'document' || request.frame().parentFrame()) return route.fallback();
        const answer = await route.fetch();
        return route.fulfill({ response: answer, body: edit(await answer.text()) });
      },
    );
  });
  if (api !== 'never') await page.waitForTimeout(300);
  const after = new Set(await page.evaluate<string[]>(PLACES));
  return { page, moved: before.filter((place) => !after.has(place)), errors: pageErrors };
}

/** Tells the profile that home was last on screen a day ago. */
async function visitedYesterday(context: BrowserContext): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(async (at) => {
    const { chrome } = globalThis as unknown as {
      chrome: { storage: { local: { set(items: object): Promise<void> } } };
    };
    await chrome.storage.local.set({ homeVisit: { at, before: 0 } });
  }, Date.now() - DAY_MS);
}

async function judge(context: BrowserContext, theme: string): Promise<void> {
  const edit = (html: string): string => withHomeAside(html, CONTESTS);
  await visitedYesterday(context);

  const failed = await open(context, '/', theme, { api: 'failed', edit });
  const [first] = WIDTHS;
  const wanted = { aside: first?.[1] ?? 0, hasStreams: true, rows: 10, answered: false };
  report(`${theme}, failed call`, [
    ...faultsOf(await failed.page.evaluate<Look>(LOOK), wanted),
    ...failed.moved.map((part) => `the failed call moved ${part}`),
    ...failed.errors.map((error) => `an error: ${error}`),
  ]);
  if (out) await failed.page.screenshot({ path: join(out, `home-${theme}-no-answer.png`) });
  await failed.page.close();

  calls = 0;
  const { page, moved } = await open(context, '/', theme, { api: 'ok', edit });
  report(`${theme}, answer`, [
    ...(moved.length ? [`the answer moved ${String(moved.length)} parts, first ${moved[0] ?? ''}`] : []),
    ...(calls === 1 ? [] : [`${String(calls)} requests for the recent actions`]),
  ]);
  for (const [width, aside] of WIDTHS) {
    await page.setViewportSize({ width, height: 1000 });
    await page.waitForTimeout(200);
    const look = await page.evaluate<Look>(LOOK);
    report(`${theme}, ${String(width)} px`, faultsOf(look, { ...wanted, aside, answered: true }));
    if (out) await page.screenshot({ path: join(out, `home-${theme}-${String(width)}.png`), fullPage: false });
  }

  await page
    .locator('#sidebar .oc-aside-more')
    .click({ timeout: 2000 })
    .catch(() => undefined);
  const long = await page.evaluate<Look>(LOOK);
  const last = WIDTHS.at(-1)?.[1] ?? 0;
  report(`${theme}, after "Show 15 more"`, faultsOf(long, { ...wanted, aside: last, rows: 25, answered: true }));

  const contributors = page.locator('#sidebar .top-contributed ~ .top-contributed');
  const isOpen = (): Promise<boolean> => contributors.locator('table.rtable').isVisible();
  const closed = await isOpen();
  await contributors
    .locator('.caption')
    .click({ timeout: 2000 })
    .catch(() => undefined);
  const opened = await isOpen();
  report(`${theme}, top contributors`, [
    ...(closed ? ['the box is open before a click'] : []),
    ...(opened ? [] : ['a click does not open the box']),
  ]);
  await page.close();

  // The choice the Contests page makes: a challenge of several days does not hold the first place.
  const busy = await open(context, '/', theme, {
    api: 'ok',
    edit: (html) => withHomeAside(html, [CHALLENGE, ...CONTESTS]),
  });
  const names = await busy.page
    .locator('#sidebar [data-oc-aside-contest] > a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')?.split('/').at(-1)));
  report(`${theme}, a running challenge`, [
    ...(names.join() === '9101,9100,9102,9103' ? [] : [`the contests stand in the order ${names.join(', ')}`]),
    ...busy.moved.map((part) => `the answer moved ${part}`),
  ]);
  if (out) await busy.page.screenshot({ path: join(out, `home-${theme}-challenge.png`) });
  await busy.page.close();

  calls = 0;
  const blog = await open(context, '/blog/entry/159436', theme, { api: 'never' });
  await blog.page.close();
  const classic = await open(context, '/', 'classic', { api: 'never', edit });
  await classic.page.waitForTimeout(1000);
  await classic.page.close();
  report(`${theme}, no request`, calls ? ['a blog page or Classic asks for the recent actions'] : []);
}

await ensureMirror();
for (const theme of THEMES) {
  const lab = await launchLab({
    build,
    viewport: { width: 1440, height: 1000 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
    pageScrollbars: true,
  });
  try {
    await judge(lab.context, theme);
  } finally {
    await lab.close();
  }
}

for (const fault of faults) console.log(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
