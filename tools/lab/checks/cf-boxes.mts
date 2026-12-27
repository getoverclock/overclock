/**
 * Checks that no box Codeforces adds can shape a page (D217). On each kind of page, in Dark and Light and at three
 * widths, it reads where the main content stands, then adds the boxes in turn to the open page (a late box) and loads
 * the page once more with all of them in its HTML. Without a sidebar column the content must keep its left edge, its
 * width and its top, with nothing at its side and no Sidebar button. On every page: no sideways scroll, nothing over
 * the top bar, Streams and the search of posts on home only, "Find user" nowhere, and an unknown box in the column, or
 * closed at the end of a page without one. In Desk and Bench the Sidebar sheet holds the boxes of the problem only. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/cf-boxes.mts <lab build> [--pages <ids>] [--widths 1440,1280,1024] [--guest] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { hasAsideColumn } from '../../../src/platforms/codeforces/aside-column';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { asGuest, SIDE_BOXES, type SideBox, SITE_NOTICE, withSideBoxes, withSiteNotice } from '../derived-boxes';
import { withoutPayAttention } from '../derived-sidebar';
import { type LabPage, resolvePagePath, selectLabPages } from '../pages';
import { labOrigin, readFixtureIndex } from '../paths';

const PAGES = [
  'home',
  'profile',
  'profile-other',
  'friends',
  'groups',
  'top',
  'recent-actions',
  'search',
  'settings',
  'talks',
  'favourites',
  'submissions',
  'user-contests',
  'calendar',
  'problemset-status',
  'customtest',
  'contest-standings',
  'submission',
  'problemset',
  'problemset-submit',
  'problem',
  'contests',
  'contest',
  'contest-problem',
  'contest-status',
  'gyms',
  'gym-contest',
  'ratings',
  'catalog',
  'edu',
  'edu-course',
  'api-help',
  'help',
  'blog-entry',
  'blog',
  'lists',
];
const GUEST_PAGES = [
  'home',
  'profile-other',
  'problemset',
  'problem',
  'contests',
  'ratings',
  'blog-entry',
  'help',
  'top',
];
const THEMES = ['overclock-dark', 'overclock-light'];
const BOXES = Object.keys(SIDE_BOXES) as SideBox[];
const TOLERANCE_PX = 0.5;
const FOOT_TOLERANCE_PX = 2;
/** A box that comes this long after the load is late: the person already reads the page. */
const LATE_MS = 300;
/** Pages open at once, as in `lab sweep`. */
const WORKERS = 4;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    pages: { type: 'string' },
    widths: { type: 'string', default: '1440,1280,1024' },
    guest: { type: 'boolean', default: false },
    out: { type: 'string' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out, guest } = options;
if (out) mkdirSync(out, { recursive: true });
const widths = options.widths.split(',').map(Number);
const { vars } = readFixtureIndex();
const pages = selectLabPages(options.pages?.split(',') ?? (guest ? GUEST_PAGES : PAGES));
const faults: string[] = [];
let judged = 0;

async function open(
  context: BrowserContext,
  path: string,
  theme: string,
  change: (html: string) => string,
): Promise<Page> {
  const { page } = await openLabPage(context, path, theme, async (tab) => {
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin(),
      async (route) => {
        if (route.request().resourceType() !== 'document' || route.request().frame().parentFrame())
          return route.fallback();
        const answer = await route.fetch();
        const html = await answer.text();
        return route.fulfill({ response: answer, body: change(guest ? asGuest(html) : html) });
      },
    );
  });
  return page;
}

interface Look {
  readonly left: number;
  readonly width: number;
  readonly top: number;
  readonly bottom: number;
  readonly sideways: number;
  /** Titles of the boxes that show, with the place and the style of each. */
  readonly boxes: readonly {
    readonly title: string;
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
    /** Space between the last thing the box draws and its lower edge. */
    readonly foot: number;
    readonly captionShows: boolean;
    readonly font: string;
    readonly past: boolean;
  }[];
  readonly font: string;
  /** Rows at the end of the page: name and whether open. */
  readonly rows: readonly {
    readonly name: string;
    readonly open: boolean;
    readonly left: number;
    readonly right: number;
    readonly top: number;
  }[];
  readonly findUser: boolean;
  readonly searches: readonly { readonly underContests: boolean; readonly action: string; readonly field: string }[];
  readonly sheet: boolean;
  readonly overBar: readonly string[];
}

/** As text, because tsx adds a helper to a named function that the page does not have. */
const LOOK = `(() => {
  const seen = (element) => element && element.checkVisibility({ visibilityProperty: true }) && element.getBoundingClientRect().width > 0;
  const content = document.querySelector('#pageContent').getBoundingClientRect();
  const bar = document.querySelector('.oc-bar')?.getBoundingClientRect();
  const px = (value) => Math.round(value * 10) / 10;
  // The contest card ends at its outline. A table cell and a button are higher than their text, so text counts by its lines.
  const endOf = (part) => {
    if (part.matches('input, img, [data-oc-aside-contest-card]')) return part.getBoundingClientRect().bottom;
    return Math.max(0, ...[...part.childNodes].filter((node) => node.nodeType === 3 && node.data.trim()).map((node) => {
      const text = document.createRange();
      text.selectNodeContents(node);
      return text.getBoundingClientRect().bottom;
    }));
  };
  const boxes = [...document.querySelectorAll('#sidebar > .sidebox')].filter(seen).map((box) => {
    const at = box.getBoundingClientRect();
    return {
      title: (box.querySelector('.caption')?.firstChild?.textContent ?? '').replace('\\u2192', '').trim(),
      left: px(at.left), right: px(at.right), top: px(at.top + scrollY),
      bottom: px(at.bottom + scrollY),
      foot: px(at.bottom - Math.max(at.top, ...[...box.querySelectorAll('*')]
        .filter(seen).map(endOf))),
      captionShows: Boolean(seen(box.querySelector('.caption'))),
      font: getComputedStyle(box).fontFamily,
      past: getComputedStyle(box).overflowX === 'visible' && box.scrollWidth > box.clientWidth + 12,
    };
  });
  const rows = [...document.querySelectorAll('.oc-end-row')].filter(seen).map((row) => {
    const at = row.getBoundingClientRect();
    return { name: row.textContent.trim(), open: row.getAttribute('aria-expanded') === 'true', left: px(at.left), right: px(at.right), top: px(at.top + scrollY) };
  });
  const searches = [...document.querySelectorAll('.oc-post-search')].filter(seen).map((holder) => {
    const form = holder.querySelector('form');
    const contests = document.querySelector('#sidebar [data-oc-aside-block="pay-attention"]');
    const gap = contests && seen(contests) ? holder.getBoundingClientRect().top - contests.getBoundingClientRect().bottom : 0;
    const between = [...document.querySelectorAll('#sidebar > .sidebox')].filter(seen).some((box) => {
      const top = box.getBoundingClientRect().top;
      return contests && top > contests.getBoundingClientRect().top && top < holder.getBoundingClientRect().top;
    });
    return { underContests: gap >= -0.5 && gap < 40 && !between, action: form.getAttribute('action') + ' ' + form.method, field: form.querySelector('input').name };
  });
  const overBar = !bar ? ['no bar'] : [...document.querySelectorAll('#sidebar > *, .lab-notice, .oc-end-row')]
    .filter((part) => seen(part) && part.getBoundingClientRect().top < bar.bottom - 0.5 && part.getBoundingClientRect().bottom > bar.top)
    .map((part) => part.className);
  return {
    left: px(content.left), width: px(content.width), top: px(content.top + scrollY), bottom: px(content.bottom + scrollY),
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    boxes, rows, searches, overBar,
    font: getComputedStyle(document.body).fontFamily,
    findUser: [...document.querySelectorAll('.handleForm')].some(seen),
    sheet: [...document.querySelectorAll('.oc-sidebar-tools button, [data-oc-sheet-open]')].some(seen),
  };
})()`;

async function lookAt(page: Page, width: number): Promise<Look> {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(
    'scrollTo(0, 0); new Promise((done) => setTimeout(() => requestAnimationFrame(() => done()), 120))',
  );
  return page.evaluate<Look>(LOOK);
}

/** What is wrong with a page that holds `added`. `before` is the same page without them. */
function faultsOf(
  look: Look,
  before: Look,
  added: readonly string[],
  { path, hasNotice }: { path: string; hasNotice: boolean },
): string[] {
  const found: string[] = [];
  const isHome = path === '/';
  const hasColumn = hasAsideColumn(path);
  const titles = look.boxes.map(({ title }) => title);
  if (!hasColumn) {
    if (Math.abs(look.left - before.left) > TOLERANCE_PX || Math.abs(look.width - before.width) > TOLERANCE_PX)
      found.push(
        `the content went from ${String(before.left)} px, ${String(before.width)} px wide, to ${String(look.left)} px, ${String(look.width)} px wide`,
      );
    if (!hasNotice && Math.abs(look.top - before.top) > TOLERANCE_PX)
      found.push(`the content went down from ${String(before.top)} to ${String(look.top)} px`);
    for (const { title, left, right, top } of look.boxes)
      if (top < look.bottom - TOLERANCE_PX || left < look.left - 1 || right > look.left + look.width + 1)
        found.push(`"${title}" stands at the side of the content`);
    if (look.sheet) found.push('a Sidebar button or sheet shows');
  }
  if (look.sideways > Math.max(0, before.sideways))
    found.push(`the page scrolls sideways by ${String(look.sideways)} px`);
  for (const part of look.overBar) found.push(`"${part}" lies over the top bar`);
  for (const { name } of look.rows)
    if (added.includes(name) && name !== 'Lab survey') found.push(`the known box "${name}" has a row at the end`);
  if (look.findUser) found.push('"Find user" shows');
  if (titles.includes('Streams') !== (isHome && added.includes('Streams')))
    found.push(`Streams ${titles.includes('Streams') ? 'shows' : 'does not show'}`);
  if (look.searches.length !== (isHome ? 1 : 0)) found.push(`${String(look.searches.length)} fields search posts`);
  for (const { underContests, action, field } of look.searches) {
    if (!underContests) found.push('the search of posts is not directly below the contests');
    if (action !== '/search get' || field !== 'query') found.push(`the search sends ${field} to ${action}`);
  }
  const known = look.boxes.filter(({ title }) => title !== 'Lab survey');
  const feet = known.map(({ foot }) => foot);
  if (isHome && Math.max(...feet) - Math.min(...feet) > FOOT_TOLERANCE_PX)
    found.push(
      `the space under the boxes differs: ${known.map(({ title, foot }) => `${title} ${String(foot)}`).join(', ')}`,
    );
  const byTop = [...look.boxes].sort((a, b) => a.top - b.top);
  for (const [at, box] of byTop.entries())
    for (const lower of byTop.slice(at + 1))
      if (lower.left < box.right && lower.right > box.left && lower.top < box.bottom - TOLERANCE_PX)
        found.push(`"${lower.title}" lies over "${box.title}"`);
  if (added.includes('Lab survey')) {
    const survey = look.boxes.find(({ title }) => title === 'Lab survey');
    const row = look.rows.find(({ name }) => name === 'Lab survey');
    if (hasColumn) {
      if (!survey) found.push('the unknown box is not in the column');
      else if (survey.font !== look.font) found.push(`the unknown box has the font ${survey.font}`);
      if (row) found.push('the unknown box has a row at the end of a page with a column');
      if (survey?.past) found.push('the unknown box is wider than the column');
    } else if (!row) found.push('the unknown box has no row at the end of the page');
    else {
      if (row.open || survey) found.push('the unknown box is open before a click');
      if (row.top < look.bottom - TOLERANCE_PX) found.push('the row of the unknown box is not under the content');
      if (row.left < look.left - 1 || row.right > look.left + look.width + 1)
        found.push('the row of the unknown box is wider than the content');
    }
  }
  return found;
}

function report(where: string, found: readonly string[]): void {
  judged++;
  for (const fault of found) faults.push(`${where}: ${fault}`);
}

/** Opens and closes the row of the unknown box: the content stays and the box stands under it, inside its width. */
async function judgeRow(page: Page, where: string, before: Look): Promise<void> {
  await page.locator('.oc-end-row', { hasText: 'Lab survey' }).click();
  const look = await page.evaluate<Look>(LOOK);
  const survey = look.boxes.find(({ title }) => title === '' || title === 'Lab survey');
  const found: string[] = [];
  if (!survey) found.push('a click does not open the unknown box');
  else if (survey.left < look.left - 1 || survey.right > look.left + look.width + 1)
    found.push('the open box is wider than the content');
  if (survey?.captionShows) found.push('the open box repeats the name on its row');
  if (look.sideways > Math.max(0, before.sideways)) found.push('the open box makes the page scroll sideways');
  if (look.width !== before.width || look.left !== before.left) found.push('the open box moves the content');
  report(`${where}, open row`, found);
}

/** Desk and Bench: the boxes leave the panes where they are, and the Sidebar sheet holds the boxes of the problem only. */
async function judgeSplit(context: BrowserContext, theme: string, lab: LabPage, layout: string): Promise<void> {
  const path = `${resolvePagePath(lab, vars)}#oc-layout=${layout}`;
  const name = `${lab.id}, ${theme}, ${layout}`;
  const read = async (html: (from: string) => string): Promise<{ page: Page; look: Look }> => {
    const page = await open(context, path, theme, html);
    return { page, look: await lookAt(page, 1440) };
  };
  const plain = await read((html) => html);
  await plain.page.close();
  const { page, look } = await read((html) => withSideBoxes(html, BOXES));
  const found: string[] = [];
  if (look.left !== plain.look.left || look.width !== plain.look.width) found.push('the boxes move the panes');
  if (look.sideways > 0) found.push(`the page scrolls sideways by ${String(look.sideways)} px`);
  if (look.boxes.length > 0) found.push('a box shows before the sheet is open');
  await page.getByRole('button', { name: 'Sidebar', exact: true }).click();
  const titles = (await lookAt(page, 1440)).boxes.map(({ title }) => title);
  if (!titles.includes('Lab survey')) found.push('the sheet does not hold the unknown box');
  for (const title of ['Streams', 'Pay attention', 'Find user'])
    if (titles.includes(title)) found.push(`the sheet holds "${title}"`);
  report(name, found);
  if (out) await page.screenshot({ path: join(out, `${lab.id}-${theme}-${layout}.png`) });
  await page.close();
}

async function judge(context: BrowserContext, theme: string): Promise<void> {
  const waiting = [...pages];
  const work = async (): Promise<void> => {
    for (let lab = waiting.shift(); lab; lab = waiting.shift()) await judgePage(context, theme, lab);
  };
  await Promise.all(Array.from({ length: WORKERS }, work));
  if (guest) return;
  for (const lab of pages.filter(({ id }) => id === 'problem' || id === 'contest-problem'))
    for (const layout of ['desk', 'bench']) await judgeSplit(context, theme, lab, layout);
}

async function judgePage(context: BrowserContext, theme: string, lab: LabPage): Promise<void> {
  const path = resolvePagePath(lab, vars);
  const { pathname } = new URL(path, labOrigin());
  const isHome = pathname === '/';
  const name = `${lab.id}, ${theme}${guest ? ', guest' : ''}`;
  const plain = isHome ? withoutPayAttention : (html: string): string => html;
  const page = await open(context, path, theme, plain);
  const before = new Map<number, Look>();
  for (const width of widths) before.set(width, await lookAt(page, width));
  const asideExists = (await page.locator('#sidebar').count()) > 0;

  if (asideExists) {
    const added: string[] = [];
    for (const box of BOXES) {
      await page.waitForTimeout(LATE_MS);
      await page.evaluate((html) => {
        document.querySelector('#sidebar')?.insertAdjacentHTML('afterbegin', html);
      }, SIDE_BOXES[box]);
      added.push(box);
      for (const width of widths) {
        const was = before.get(width);
        if (was)
          report(
            `${name}, ${String(width)} px, late ${box}`,
            faultsOf(await lookAt(page, width), was, added, { path: pathname, hasNotice: false }),
          );
      }
    }
  }
  await page.evaluate((html) => {
    document.querySelector('#pageContent')?.parentElement?.insertAdjacentHTML('beforebegin', html);
  }, SITE_NOTICE);
  for (const width of widths) {
    const was = before.get(width);
    const look = await lookAt(page, width);
    if (was)
      report(
        `${name}, ${String(width)} px, late notice`,
        look.overBar.map((part) => `"${part}" lies over the top bar`),
      );
  }
  await page.close();

  const full = await open(context, path, theme, (html) => withSiteNotice(withSideBoxes(plain(html), BOXES)));
  for (const width of widths) {
    const was = before.get(width);
    if (!was) continue;
    const where = `${name}, ${String(width)} px, sent by the server`;
    report(where, faultsOf(await lookAt(full, width), was, BOXES, { path: pathname, hasNotice: true }));
    if (out) await full.screenshot({ path: join(out, `${lab.id}-${theme}-${String(width)}.png`), fullPage: false });
  }
  const last = widths.at(-1);
  const was = last === undefined ? undefined : before.get(last);
  if (was && !hasAsideColumn(pathname) && (await full.locator('.oc-end-row', { hasText: 'Lab survey' }).count()))
    await judgeRow(full, name, was);
  await full.close();
}

await ensureMirror();
for (const theme of THEMES) {
  const lab = await launchLab({
    build,
    viewport: { width: 1440, height: 900 },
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
