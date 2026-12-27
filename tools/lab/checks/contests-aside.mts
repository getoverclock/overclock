/**
 * Checks the next contest and the side column of the Contests page (D220), in Dark and Light, in all four views and at
 * three widths. The next contest stands in the centre: as a card in Lineup and Board, else as one line of 44 px over the list
 * with at most one primary button. "Pay attention" is out when the list has every contest of it, and stays when it has
 * one more. "Recent virtual contests" has its full name and rows of one height, and each row keeps the link into the
 * contest, the link of the date and the cross. Nothing scrolls sideways. Then the line in each state of the contest, also
 * on a phone, where it has two rows. Last the letters and the rating result in the rows of the past contests (D230,
 * contest-letters.ts), and the hover card of a letter while the API refuses (D304, contest-letter-card.ts).
 * While a round runs the page has one list with that round (ROUND_PAGES, D247): it has no line over it in any view, and
 * Lineup, which also stands in for Grid there, has the round in its card.
 * Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/contests-aside.mts <lab build> [--part aside|letters|card] [--widths 1440,1280,1024] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { ROUND_PAGES, roundPath, withRunningRound } from '../derived-contests';
import { NEXT_STATES, type NextState, withNextContest, withUnlistedAttention } from '../derived-next-contest';
import { labOrigin } from '../paths';
import { judgeLetterCard } from './contest-letter-card';
import { judgeLetters } from './contest-letters';

const THEMES = ['overclock-dark', 'overclock-light'];
const VIEWS = ['lineup', 'board', 'grid', 'table'] as const;
const PHONE = 360;
/** On a phone the line has two rows. */
const lineHeight = (width: number): number => (width === PHONE ? 76 : 44);
const ROW_HEIGHT = 54;
const ROWS_SHOWN = 5;
const HEADING = 'Recent virtual contests';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    widths: { type: 'string', default: '1440,1280,1024' },
    out: { type: 'string' },
    part: { type: 'string', default: 'all' },
  },
});
if (!['all', 'aside', 'letters', 'card'].includes(options.part))
  throw new Error('--part is all, aside, letters or card');
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const widths = options.widths.split(',').map(Number);
const faults: string[] = [];
let judged = 0;

async function open(
  context: BrowserContext,
  view: string,
  theme: string,
  change: (html: string) => string = (html) => html,
  path = '/contests',
): Promise<Page> {
  const { page } = await openLabPage(context, `${path}#oc-contests=${view}`, theme, async (tab) => {
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin(),
      async (route) => {
        if (route.request().resourceType() !== 'document' || route.request().frame().parentFrame())
          return route.fallback();
        const answer = await route.fetch({ url: new URL('/contests', labOrigin()).href });
        return route.fulfill({ response: answer, body: change(await answer.text()) });
      },
    );
  });
  return page;
}

interface Look {
  readonly sideways: number;
  readonly card: string | null;
  readonly line: {
    readonly name: string;
    readonly text: string;
    readonly height: number;
    readonly past: boolean;
    readonly emblem: boolean;
    readonly primary: readonly string[];
  } | null;
  readonly attention: boolean;
  readonly heading: string | null;
  readonly rows: readonly {
    readonly name: string;
    readonly height: number;
    readonly nameLeft: number;
    readonly enter: boolean;
    readonly date: boolean;
    readonly cross: boolean;
    readonly result: string;
    readonly past: boolean;
  }[];
}

/** As text, because tsx adds a helper to a named function that the page does not have. */
const LOOK = `(() => {
  const seen = (part) => Boolean(part && part.checkVisibility({ visibilityProperty: true }) && part.getBoundingClientRect().width > 0);
  const px = (value) => Math.round(value * 10) / 10;
  const words = (part) => (part?.textContent ?? '').replace(/\\s+/g, ' ').trim();
  const first = (selector) => [...document.querySelectorAll(selector)].find(seen);
  const line = first('.oc-contest-next');
  const card = first('.oc-contest-hero__title, .oc-contest-large__title, .oc-contest-tile[data-lead] .oc-contest-tile__name');
  const box = first('#sidebar > .virtual-contests');
  return {
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    card: card ? words(card) : null,
    line: line ? {
      name: words(line.querySelector('.oc-contest-next__name')), text: words(line),
      height: px(line.getBoundingClientRect().height),
      past: line.scrollWidth > line.clientWidth + 1 || [...line.children].filter(seen).some((part) =>
        part.getBoundingClientRect().top < line.getBoundingClientRect().top || part.getBoundingClientRect().bottom > line.getBoundingClientRect().bottom),
      emblem: seen(line.querySelector('.oc-contest-emblem')),
      primary: [...line.querySelectorAll('.oc-button--primary')].filter(seen).map(words),
    } : null,
    attention: seen(document.querySelector('#sidebar > .sidebox:has(.contest-state-phase)')),
    heading: box ? words(box.querySelector('.caption')) : null,
    rows: [...(box?.querySelectorAll('tr') ?? [])].filter((row) => seen(row) && row.querySelector('td')).map((row) => {
      const enter = row.querySelector('td:first-child > a');
      return {
        name: words(row.querySelector('td')).slice(0, 40), height: px(row.getBoundingClientRect().height),
        nameLeft: enter ? px(enter.getBoundingClientRect().left) : 0,
        enter: seen(enter) && /^\\/(contest|gym)\\/\\d+$/.test(enter.getAttribute('href')) && enter.title !== '' && enter.getAttribute('aria-label') === enter.title,
        date: seen(row.querySelector('a.change-virtual-contest-start-time')) && row.querySelectorAll('a.change-virtual-contest-start-time').length === 1,
        cross: seen(row.querySelector('a.delete-virtual-contest')),
        result: words(row.querySelector('.oc-aside-virtual__result')),
        past: row.getBoundingClientRect().right > box.getBoundingClientRect().right + 9,
      };
    }),
  };
})()`;

async function lookAt(page: Page, width: number): Promise<Look> {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(
    'scrollTo(0, 0); new Promise((done) => setTimeout(() => requestAnimationFrame(() => done()), 120))',
  );
  return page.evaluate<Look>(LOOK);
}

function faultsOf(look: Look, view: string, width: number, isListed: boolean): string[] {
  const found: string[] = [];
  const { line, card, rows } = look;
  if (view === 'lineup' || view === 'board') {
    if (!card) found.push(`${view} has no card of the next contest`);
    if (line) found.push(`${view} has the line beside its card`);
  } else if (!line) found.push('the next contest is not over the list');
  else {
    if (!line.name) found.push('the line names no contest');
    if (!line.emblem) found.push('the line has no emblem');
    if (line.height !== lineHeight(width)) found.push(`the line is ${String(line.height)} px high`);
    if (line.past) found.push('the line does not fit its room');
    if (line.primary.length > 1) found.push(`the line has ${String(line.primary.length)} primary buttons`);
  }
  if (isListed && look.attention) found.push('the side column names the contests of the list again');
  if (!isListed && !look.attention) found.push('the side box is gone with a contest that the list does not have');
  if (look.heading !== HEADING) found.push(`the heading is "${String(look.heading)}"`);
  if (rows.length !== ROWS_SHOWN) found.push(`${String(rows.length)} virtual contests show`);
  const lefts = new Set(rows.map(({ nameLeft }) => nameLeft));
  if (lefts.size > 1) found.push(`the names start at ${[...lefts].join(', ')} px`);
  for (const { name, height, enter, date, cross, past } of rows) {
    if (height !== ROW_HEIGHT) found.push(`"${name}" is ${String(height)} px high`);
    if (!enter) found.push(`"${name}" has no link with its whole name`);
    if (!date) found.push(`"${name}" has no link for its date`);
    if (!cross) found.push(`"${name}" has no cross`);
    if (past) found.push(`"${name}" is wider than the column`);
  }
  if (look.sideways > 0) found.push(`the page scrolls sideways by ${String(look.sideways)} px`);
  return found;
}

function report(where: string, found: readonly string[]): void {
  judged++;
  for (const fault of found) faults.push(`${where}: ${fault}`);
}

const STATE_WORDS: Readonly<Record<NextState, RegExp>> = {
  register: /until start ?Register\d/,
  registered: /until start ?Registered\d/,
  running: /Running, .+ left ?Enter\d/,
  closed: /until start ?\d+ upcoming/,
};
const PRIMARY: Readonly<Record<NextState, readonly string[]>> = {
  register: ['Register'],
  registered: [],
  running: ['Enter'],
  closed: [],
};

async function judge(context: BrowserContext, theme: string): Promise<void> {
  // The first page stores the user's submissions and rating, as an earlier visit does.
  const earlier = await open(context, 'grid', theme);
  await earlier.waitForTimeout(1000);
  await earlier.close();
  for (const view of VIEWS) {
    const page = await open(context, view, theme);
    for (const width of widths) {
      const look = await lookAt(page, width);
      report(`${view}, ${theme}, ${String(width)} px`, faultsOf(look, view, width, true));
      if (width === widths[0] && !look.rows.some(({ result }) => / solved$/.test(result)))
        report(`${view}, ${theme}`, ['no virtual contest has a result, with the submissions stored']);
      if (out) await page.screenshot({ path: join(out, `${view}-${theme}-${String(width)}.png`) });
    }
    const row = page.locator('.virtual-contests tr:has(td)').first();
    await row.hover();
    const fills = await row
      .locator('td')
      .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).backgroundColor));
    report(
      `${view}, ${theme}, a row under the pointer`,
      fills.every((fill) => fill === 'rgba(0, 0, 0, 0)') ? [] : ['its cells have a fill of their own'],
    );
    await page.close();
    const other = await open(context, view, theme, withUnlistedAttention);
    report(
      `${view}, ${theme}, a contest that is not in the list`,
      faultsOf(await lookAt(other, 1440), view, 1440, false),
    );
    await other.close();
  }
  // While a round runs the page is that round: its card in Lineup, and no line that names it a second time.
  for (const [name, round] of Object.entries(ROUND_PAGES))
    for (const view of VIEWS) {
      const page = await open(context, view, theme, (html) => withRunningRound(html, round), roundPath(round));
      for (const width of [1440, PHONE]) {
        const look = await lookAt(page, width);
        const drawn = await page.evaluate(() => document.documentElement.dataset.ocContestsLayout);
        const found: string[] = [];
        if (look.line) found.push(`a line over the list says "${look.line.text}"`);
        if (view === 'grid' && drawn === 'grid') found.push('Grid is drawn without a past contest');
        if (
          drawn === 'lineup' &&
          !round.contests.some(({ name }) => look.card && name.startsWith(look.card.split(' Div.')[0] ?? ''))
        )
          found.push(`the card names "${String(look.card)}"`);
        if (look.sideways > 0) found.push(`the page scrolls sideways by ${String(look.sideways)} px`);
        // Codeforces sends no side column with the short page of a round.
        const heading = round.form === 'past' ? null : HEADING;
        if (look.heading !== heading) found.push(`the heading is "${String(look.heading)}"`);
        report(`${name}, ${view}, ${theme}, ${String(width)} px`, found);
        if (out) await page.screenshot({ path: join(out, `${name}-${view}-${theme}-${String(width)}.png`) });
      }
      await page.close();
    }
  for (const state of NEXT_STATES) {
    // Grid has the longest line, with the button that unfolds the list.
    const page = await open(context, 'grid', theme, (html) => withNextContest(html, state));
    for (const width of [1440, PHONE]) {
      const look = await lookAt(page, width);
      const { line } = look;
      const found = faultsOf(look, 'grid', width, true);
      if (!line || !STATE_WORDS[state].test(line.text)) found.push(`the line says "${String(line?.text)}"`);
      if (String(line?.primary) !== String(PRIMARY[state]))
        found.push(`the primary buttons are "${String(line?.primary)}"`);
      report(`line, ${state}, ${theme}, ${String(width)} px`, found);
      if (out && line)
        await page
          .locator('.oc-contest-next')
          .screenshot({ path: join(out, `line-${state}-${theme}-${String(width)}.png`) });
    }
    await page.close();
  }
}

await ensureMirror();
const parts = (['aside', 'letters', 'card'] as const).filter((part) => options.part === 'all' || options.part === part);
for (const theme of THEMES)
  // A profile for each part, because what one account stored would show in the rows of the other.
  for (const part of parts) {
    const lab = await launchLab({
      build,
      viewport: { width: 1440, height: 900 },
      scale: 1,
      keepProfile: false,
      userSettings: false,
      pageScrollbars: true,
    });
    try {
      if (part === 'aside') await judge(lab.context, theme);
      else if (part === 'letters') await judgeLetters(lab.context, theme, report, out);
      else await judgeLetterCard(lab.context, theme, report, out);
    } finally {
      await lab.close();
    }
  }

for (const fault of faults) console.log(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
