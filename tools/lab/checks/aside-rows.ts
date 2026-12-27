import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { ensureMirror, gotoLabPage, launchLab, type LaunchOptions, screenshot } from '../browser';
import { assertOverclockRan } from '../build-check';
import { resolvePagePath, selectLabPages } from '../pages';
import { labOrigin, readFixtureIndex } from '../paths';

const PHONE = 360;
const WIDTHS = [1440, PHONE] as const;
const TOLERANCE_PX = 0.5;
/** Between two reads of the countdowns: more than the second in which each must change. */
const TICK_MS = 1200;

export interface ContestRow {
  readonly name: string;
  /** Left edges of the emblem and the name. */
  readonly lefts: readonly number[];
  readonly actionRight: number | null;
  /** The link to register stands in the place of the action. */
  readonly actionInPlace: boolean;
  /** Colour of the emblem's mark, and the one its plate asks for. */
  readonly mark: readonly [drawn: string, asked: string];
}

const spread = (values: readonly number[]): number => (values.length ? Math.max(...values) - Math.min(...values) : 0);

/** What is off in the rows of the "Pay attention" box, in words. */
export function contestRowFaults(rows: readonly ContestRow[]): string[] {
  const faults: string[] = [];
  if (!rows.length) return ['no contest of the box has its row'];
  for (const [index, part] of ['emblem', 'name'].entries()) {
    const lefts = rows.map((row) => row.lefts[index] ?? Number.NaN);
    if (!(spread(lefts) <= TOLERANCE_PX)) faults.push(`the ${part} starts at ${lefts.join(', ')}`);
  }
  for (const { name, actionInPlace, mark } of rows) {
    if (mark[0] !== mark[1]) faults.push(`${name}: the mark of the emblem is ${mark[0]}, not ${mark[1]}`);
    if (!actionInPlace) faults.push(`${name}: the link to register is not in the place of the action`);
  }
  const rights = rows.flatMap(({ actionRight }) => actionRight ?? []);
  if (spread(rights) > TOLERANCE_PX) faults.push(`the actions end at ${rights.join(', ')}`);
  return faults;
}

export interface ActionRow {
  readonly title: string;
  readonly left: number;
  readonly lines: number;
  readonly height: number;
  readonly titleHref: string;
  readonly handleHref: string;
  readonly titleAfterIcon: boolean;
  readonly arrow: boolean;
  /** The accessible name of each mark, empty when it has none. */
  readonly marks: readonly string[];
}

/** What is off in the rows of the recent actions, in words. */
export function actionRowFaults(rows: readonly ActionRow[]): string[] {
  if (!rows.length) return ['the recent actions have no row'];
  const faults: string[] = [];
  if (spread(rows.map(({ left }) => left)) > TOLERANCE_PX)
    faults.push(`the titles start at ${[...new Set(rows.map(({ left }) => Math.round(left)))].join(', ')}`);
  if (spread(rows.map(({ height }) => height)) > TOLERANCE_PX)
    faults.push(`the rows are ${[...new Set(rows.map(({ height }) => Math.round(height)))].join(', ')} px high`);
  for (const { title, lines, titleHref, handleHref, titleAfterIcon, arrow, marks } of rows) {
    const name = title.slice(0, 40);
    if (!titleAfterIcon) faults.push(`${name}: the title is not right after the icon`);
    if (lines > 1) faults.push(`${name}: the title has ${String(lines)} lines`);
    if (arrow) faults.push(`${name}: an arrow is left`);
    if (marks.some((mark) => !mark)) faults.push(`${name}: a mark has no name`);
    if (!/^\/(?:blog\/entry\/\d+|edu\/course\/\d+)/.test(titleHref))
      faults.push(`${name}: the title leads to ${titleHref}`);
    if (!/^\/profile\/./.test(handleHref)) faults.push(`${name}: the handle leads to ${handleHref}`);
  }
  return faults;
}

// Strings, because tsx wraps named functions in a helper the page does not have.
const READ_CONTESTS = `[...document.querySelectorAll("#sidebar [data-oc-sidebar-notice]")]
  .filter((row) => row.querySelector('.contest-state-phase')).map((row) => {
  const box = (element) => element ? element.getBoundingClientRect() : { left: NaN, right: NaN };
  const name = row.querySelector('a:not([href^="/contestRegistration"])');
  const action = row.querySelector('a[href^="/contestRegistration"]');
  const emblem = row.querySelector('.oc-contest-emblem');
  const probe = emblem && emblem.appendChild(document.createElement('i'));
  if (probe) probe.style.color = 'var(--oc-contest-mark)';
  const mark = emblem ? [getComputedStyle(emblem).color, getComputedStyle(probe).color] : ['absent', 'a colour'];
  probe?.remove();
  return {
    name: name.textContent,
    lefts: [emblem, name].map((part) => box(part).left),
    actionRight: action ? box(action).right : null,
    mark,
    actionInPlace: !action || action.parentElement.matches('.oc-aside-contest__action, .oc-aside-contest__state'),
  };
})`;
const READ_ACTIONS = `[...document.querySelectorAll(
  '#sidebar .recent-actions li > div, #sidebar ._EduRecentActionCommentEntryFrame_comment')]
  .filter((row) => row.checkVisibility()).map((row) => {
  const links = [...row.querySelectorAll('a')].filter((link) => link.textContent.trim());
  const handle = links.find((link) => link.matches('.rated-user'));
  const title = links.find((link) => link.parentElement.matches('[data-oc-aside-action]'))
    || links.filter((link) => link !== handle).at(-1);
  const box = title.getBoundingClientRect();
  return {
    title: title.textContent.trim(),
    left: box.left,
    lines: Math.round(box.height / parseFloat(getComputedStyle(title).lineHeight)),
    titleHref: title.getAttribute('href'),
    handleHref: handle ? handle.getAttribute('href') : '',
    height: row.getBoundingClientRect().height,
    titleAfterIcon: row.children[1] === title,
    arrow: row.textContent.includes('\u2192'),
    marks: [...row.querySelectorAll('img')].filter((image) => !image.closest('[hidden]')).map((image) => image.closest('[role="img"][aria-label]')?.getAttribute('aria-label') || ''),
  };
})`;
/** The boxes a page has; a page that is not here has the contests alone. */
const BOXES: Readonly<Partial<Record<string, readonly ('contests' | 'actions')[]>>> = {
  home: ['contests', 'actions'],
  'blog-entry': ['contests', 'actions'],
  'edu-course': ['actions'],
};
// Codeforces writes "3 days" for a long time and changes it once a day, so only a clock must tick.
const READ_TIMES = `[...document.querySelectorAll('#sidebar .contest-state-phase ~ .countdown, #sidebar .oc-aside-contest__count')]
  .map((time) => time.textContent.trim())`;
const CLOCK = /^\d+:\d\d:\d\d$/;

const contest = (phase: string, id: number, name: string, time: string, after = ''): string =>
  `<div style="text-align:center;border-bottom: 1px solid rgb(185, 185, 185);margin:0 -0.5em 0.5em -0.5em;padding: 0 1em 0.5em 1em;">
    <span class='contest-state-phase'>${phase}</span><br/><a href="/contest/${String(id)}">${name}</a><br/><span class='countdown' home='//codeforces.com/codeforces.org/s/99633' noRedirection='true' textBeforeRedirect=''>${time}</span>${after}
  </div>`;
const register = (id: number): string => `<br/><a href="/contestRegistration/${String(id)}">Register now »</a>`;
const EXTRA =
  '<div class="notice">*has extra registration<i class="icon-question-sign clickable-title" title="If you are late to register in 5 minutes before the start, you can register later during the extra registration."></i></div>';

/** Every form of a contest in the box. The saved pages hold only a running and a coming one, both with Register. */
const BUILT_ROWS = [
  contest('Contest is running', 2291, 'ICPC 2026 Online Challenge 2 powered by Huawei', '03:29:30', register(2291)),
  contest('Before contest', 2302, 'Codeforces Round 1142 (Div. 1)', '07:04:30'),
  contest('Before contest', 2303, 'Codeforces Round 1142 (Div. 2)', '07:04:30'),
  contest('Before contest', 2304, 'Codeforces Round 1142 (Div. 3)', '07:04:31', register(2304) + EXTRA),
];

/** The page with every form of a contest in its box. Throws when the page has no such box. */
export function withBuiltContests(html: string): string {
  const box = /(Pay attention[\s\S]*?<div style="padding: 0\.5em;">)[\s\S]*?(\n<\/div>\s*<\/div>)/;
  if (!box.test(html)) throw new Error('the page has no "Pay attention" box');
  return html.replace(box, (_, start: string, end: string) => `${start}\n${BUILT_ROWS.join('\n')}${end}`);
}

export interface AsideRowsOptions {
  readonly launch: LaunchOptions;
  readonly themes: readonly string[];
  readonly pages: readonly string[];
  /** A folder for a picture of each box. */
  readonly out?: string | undefined;
}

/** Answers the page itself with an edited copy, and passes on everything the page loads. */
async function serveEdited(page: Page, path: string, edit: (html: string) => string): Promise<void> {
  // After its first page Codeforces' service worker answers the next ones, and a route never sees those requests.
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Network.enable');
  await devtools.send('Network.setBypassServiceWorker', { bypass: true });
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: edit(await response.text()) });
    },
  );
}

/** The contests: their rows, and countdowns that still tick after their nodes were moved. */
async function readContests(page: Page): Promise<{ rows: number; faults: string[] }> {
  const rows = await page.evaluate<ContestRow[]>(READ_CONTESTS);
  const before = await page.evaluate<string[]>(READ_TIMES);
  await page.waitForTimeout(TICK_MS);
  const after = await page.evaluate<string[]>(READ_TIMES);
  const faults = contestRowFaults(rows);
  const still = before.filter((time, index) => CLOCK.test(time) && time === after[index]);
  if (still.length) faults.push(`a countdown rests at ${still.join(', ')}`);
  return { rows: rows.length, faults };
}

/**
 * Judges the rows of the aside at desktop and phone width: one grammar and one left edge per part, in the contests of
 * the "Pay attention" box and in the recent actions. The contests are read as saved, then in every form.
 */
export async function asideRowsCheck(options: AsideRowsOptions): Promise<{ ok: boolean; runs: unknown[] }> {
  await ensureMirror();
  const { vars } = readFixtureIndex();
  const { out } = options;
  if (out) mkdirSync(out, { recursive: true });
  const runs: { page: string; theme: string; width: number; box: string; rows: number; faults: string[] }[] = [];
  const lab = await launchLab(options.launch);
  try {
    for (const { id, path, label } of selectLabPages(options.pages))
      for (const theme of options.themes)
        for (const width of WIDTHS)
          for (const data of ['saved', 'built'] as const) {
            const boxes = BOXES[id] ?? ['contests'];
            if (data === 'built' && !boxes.includes('contests')) continue;
            const page = await lab.context.newPage();
            await page.setViewportSize({ width, height: 900 });
            const url = new URL(resolvePagePath({ id, path, label }, vars), labOrigin());
            if (data === 'built') await serveEdited(page, url.pathname, withBuiltContests);
            url.searchParams.set('oc-theme', theme);
            await gotoLabPage(page, url);
            await assertOverclockRan(page);
            // Outside the pages they belong to the Focused aside leaves the boxes out.
            await page.evaluate(`document.documentElement.classList.add('oc-aside-all')`);
            const picture = async (box: string, clip: string): Promise<void> => {
              if (out)
                await screenshot(page, join(out, `${box}-${id}-${String(width)}-${theme}.png`), { full: false, clip });
            };
            if (boxes.includes('contests')) {
              const { rows, faults } = await readContests(page);
              if (data === 'built' && rows !== BUILT_ROWS.length)
                faults.push(`the box has ${String(rows)} of the ${String(BUILT_ROWS.length)} built contests`);
              await picture(`contests-${data}`, "#sidebar > [data-oc-aside-block='pay-attention']");
              runs.push({ page: id, theme, width, box: `contests, ${data}`, rows, faults });
            }
            if (boxes.includes('actions') && data === 'saved') {
              const rows = await page.evaluate<ActionRow[]>(READ_ACTIONS);
              await picture(
                'actions',
                "#sidebar > [data-oc-aside-block='recent-actions'], #sidebar > ._EduRecentActionsSidebarFrame_recentActions",
              );
              runs.push({
                page: id,
                theme,
                width,
                box: 'recent actions',
                rows: rows.length,
                faults: actionRowFaults(rows),
              });
            }
            await page.close();
          }
  } finally {
    await lab.close();
  }
  return { ok: runs.every(({ faults }) => faults.length === 0), runs };
}
