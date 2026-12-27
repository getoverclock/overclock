/**
 * The "You" cell of the past contests in Lineup and Board (D230): the letters of the problems over the change, the new
 * rating and the rank. An invented account has one contest of each kind; what it did is written into the storage of the
 * extension, so no page asks for anything.
 */
import { join } from 'node:path';

import type { BrowserContext, Page } from 'playwright';

import type { Submission } from '../../../src/platforms/codeforces/api/types';
import { summarizeSubmissions } from '../../../src/platforms/codeforces/submission-summary';
import { openLabPage } from '../browser';
import { labOrigin } from '../paths';

const VIEWER = 'LabViewer';
/** The narrow setting of the reading width gives the list 936 px at 1440 px. */
const WIDTHS = [1649, 1440, 1024, 800, 360] as const;
const PHONE = 360;
/** The list is under 700 px here: one letter less, and no rank. */
const isNarrow = (listWidth: number): boolean => listWidth < 700;
const NEWEST = 1_766_000_000;

type Kind = 'CONTESTANT' | 'VIRTUAL' | 'PRACTICE';
interface Case {
  readonly what: string;
  readonly problems: string;
  /** `null`: the problem list of the contest is not stored. */
  readonly isListed?: false;
  /** Letters with what happened: `+` solved in the run, `*` solved in practice, `-` tried. */
  readonly did?: string;
  readonly run?: Kind;
  readonly rating?: readonly [from: number, to: number, rank: number];
  /** The letters that show in a wide list and in a narrow one, with their states, and the count. */
  readonly wide: string;
  readonly narrow: string;
}

/** Splits "A B C1" into the indexes. */
const indexesOf = (words: string): string[] => words.split(' ').filter(Boolean);

const CASES: readonly Case[] = [
  {
    what: 'all solved, rated up',
    problems: 'A B C D E F',
    did: 'A+ B+ C+ D+ E+ F*',
    run: 'CONTESTANT',
    rating: [1517, 1565, 4210],
    wide: 'A:in B:in C:in D:in E:in F:later 6/6',
    narrow: 'A:in B:in C:in D:in E:in F:later',
  },
  {
    what: 'some solved, rated down',
    problems: 'A B C1 C2 D E',
    did: 'A+ B+ C1* C2-',
    run: 'CONTESTANT',
    rating: [1565, 1441, 12_345],
    wide: 'A:in B:in C1:later C2:failed D:untried E:untried 3/6',
    narrow: 'A:in B:in C1:later C2:failed D:untried E:untried',
  },
  { what: 'not touched', problems: 'A B C D E F', wide: '', narrow: '' },
  {
    what: '9 problems, practice only',
    problems: 'A B C D E F G H I',
    did: 'A* B* I-',
    run: 'PRACTICE',
    wide: 'A:later B:later C:untried D:untried E:untried F:untried G:untried +2:failed',
    narrow: 'A:later B:later C:untried D:untried E:untried F:untried +3:failed',
  },
  {
    what: '14 problems, virtual',
    problems: 'A B C D E F G H I J K L M N',
    did: 'A+ B- N+',
    run: 'VIRTUAL',
    wide: 'A:in B:failed C:untried D:untried E:untried F:untried G:untried +7:later',
    narrow: 'A:in B:failed C:untried D:untried E:untried F:untried +8:later',
  },
  {
    what: 'first contest, nothing solved',
    problems: 'A B C D E',
    did: 'A-',
    run: 'CONTESTANT',
    rating: [0, 394, 23_456],
    wide: 'A:failed B:untried C:untried D:untried E:untried 0/5',
    narrow: 'A:failed B:untried C:untried D:untried E:untried 0/5',
  },
  {
    what: 'rated, no submission stored',
    problems: 'A B C D E F',
    rating: [394, 812, 7],
    wide: '',
    narrow: '',
  },
  {
    what: '7 problems, unrated',
    problems: 'A B C D E F G',
    did: 'A+ C-',
    run: 'CONTESTANT',
    wide: 'A:in B:untried C:failed D:untried E:untried F:untried G:untried',
    narrow: 'A:in B:untried C:failed D:untried E:untried F:untried G:untried',
  },
  {
    what: '8 problems, practice only',
    problems: 'A B C D E F G H',
    did: 'B*',
    run: 'PRACTICE',
    wide: 'A:untried B:later C:untried D:untried E:untried F:untried G:untried H:untried',
    narrow: 'A:untried B:later C:untried D:untried E:untried F:untried +2:untried',
  },
  {
    what: 'problem list not known',
    problems: 'A B C D E F',
    isListed: false,
    did: 'B* D-',
    run: 'PRACTICE',
    wide: 'B:later D:failed',
    narrow: 'B:later D:failed',
  },
];

function submissionsOf(contestId: number, { did = '', run = 'PRACTICE' }: Case): Submission[] {
  return indexesOf(did).map((word, i): Submission => {
    const index = word.slice(0, -1);
    const isLate = word.endsWith('*') || run === 'PRACTICE';
    return {
      id: contestId * 100 + i,
      contestId,
      creationTimeSeconds: NEWEST + contestId * 100 + i,
      relativeTimeSeconds: isLate ? 2_147_483_647 : 600 + i,
      problem: { contestId, index, name: `Lab problem ${index}`, type: 'PROGRAMMING', rating: 1700, tags: [] },
      author: {
        contestId,
        members: [{ handle: VIEWER }],
        participantType: isLate ? 'PRACTICE' : run,
        ghost: false,
      },
      programmingLanguage: 'C++20 (GCC 13-64)',
      verdict: word.endsWith('-') ? 'WRONG_ANSWER' : 'OK',
      testset: 'TESTS',
      passedTestCount: 5,
      timeConsumedMillis: 0,
      memoryConsumedBytes: 0,
    };
  });
}

/** The storage of an account that did `CASES` in the contests `ids`. */
export function storageOf(ids: readonly number[]): Record<string, unknown> {
  // The entries of core/storage/cache.ts: when it was loaded, and the value.
  const t = Date.now();
  const of = CASES.map((own, i) => ({ own, id: ids[i] ?? 0 }));
  const changes = of.flatMap(({ own: { rating }, id }, i) =>
    rating
      ? [
          {
            contestId: id,
            contestName: `Lab round ${String(i)}`,
            handle: VIEWER,
            rank: rating[2],
            ratingUpdateTimeSeconds: NEWEST - i,
            oldRating: rating[0],
            newRating: rating[1],
          },
        ]
      : [],
  );
  const lists = of
    .filter(({ own }) => own.isListed !== false)
    .map(({ own, id }) => [
      `cache:contestList:${String(id)}`,
      {
        t,
        v: {
          name: '',
          isWhole: true,
          askedAtMs: t,
          problems: indexesOf(own.problems).map((index) => ({
            index,
            name: `Lab problem ${index}`,
            rating: 1700,
            tags: [],
          })),
        },
      },
    ]);
  const key = VIEWER.toLowerCase();
  return {
    [`cache:user3:${key}`]: { t, v: summarizeSubmissions(of.flatMap(({ own, id }) => submissionsOf(id, own))) },
    [`cache:rating:${key}`]: { t, v: changes },
    ...Object.fromEntries(lists),
  };
}

export async function open(context: BrowserContext, view: string, theme: string, isSignedIn = true): Promise<Page> {
  const { page } = await openLabPage(context, `/contests#oc-contests=${view}`, theme, async (tab) => {
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin() && url.pathname === '/contests',
      async (route) => {
        const answer = await route.fetch();
        const html = (await answer.text()).replace(
          /(<div class="lang-chooser">[\s\S]*?)<a href="\/profile\/[^"]*">[^<]*<\/a>/,
          (_, start) =>
            `${String(start)}${isSignedIn ? `<a href="/profile/${VIEWER}">${VIEWER}</a>` : '<a href="/enter">Enter</a>'}`,
        );
        await route.fulfill({ response: answer, body: html });
      },
    );
  });
  return page;
}

export const importInto = (page: Page, message: Record<string, unknown>, answer: string): Promise<void> =>
  page.evaluate(
    ([sent, type]) =>
      new Promise<void>((done) => {
        addEventListener('message', ({ data }: MessageEvent<{ type?: string } | null>) => {
          if (data?.type === type) done();
        });
        postMessage(sent, '*');
      }),
    [message, answer] as const,
  );

interface SeenRow {
  readonly letters: string;
  readonly links: boolean;
  readonly labels: string;
  readonly change: string;
  readonly rating: string;
  readonly rank: string;
  readonly words: string;
  readonly lefts: readonly number[];
  readonly faults: readonly string[];
}
interface Seen {
  readonly list: number;
  readonly sideways: number;
  readonly rows: readonly SeenRow[];
  readonly untouched: number;
}

/** As text, because tsx adds a helper to a named function that the page does not have. */
const SEEN = `(() => {
  const shown = (part) => Boolean(part && part.checkVisibility({ visibilityProperty: true }) && part.getBoundingClientRect().width > 0);
  const words = (part) => (part?.textContent ?? '').replace(/\\s+/g, ' ').trim();
  const box = (part) => part.getBoundingClientRect();
  const rows = [...document.querySelectorAll('tr[data-oc-contest-row="past"]')];
  const read = (row) => {
    const faults = [];
    const cell = row.querySelector('td[data-oc-contest-cell="state"]');
    const line = cell.querySelector('.oc-contest-letters');
    const inLine = (part) => shown(part) && box(part).top < box(line).bottom - 2;
    const letters = line ? [...line.children].filter(inLine) : [];
    for (const part of letters) {
      if (Math.abs(box(part).top + box(part).bottom - box(letters[0]).top - box(letters[0]).bottom) > 2) faults.push(words(part) + ' is off the line');
      // On a phone the letters may take 4 px of the gap before the actions.
      if (box(part).right > box(cell).right + 4.5) faults.push(words(part) + ' ends past the cell');
      if (part.scrollWidth > part.clientWidth + 1) faults.push(words(part) + ' does not fit its tile');
    }
    const parts = [...row.querySelectorAll('.oc-contest-outcome, .oc-contest-meta__rank')].filter((part) => shown(part) && words(part));
    const outcome = parts[0];
    const strip = row.querySelector('.oc-contest-meta');
    for (const dot of shown(strip) ? strip.querySelectorAll('.oc-contest-meta__who > :first-child > .oc-contest-meta__dot') : [])
      if (box(dot).top > box(strip).top + 10 && box(dot).left > box(strip).left + 0.5) faults.push('the second line starts with a dot');
    if (parts.length > 1) faults.push('the result stands twice');
    const meta = outcome?.closest('.oc-contest-meta__when');
    const seen = (selector) => {
      const part = outcome?.querySelector(selector);
      if (!shown(part) || (meta && box(part).top >= box(meta).bottom)) return null;
      if (box(part).right > box(meta ?? cell).right + 0.5) faults.push(words(part) + ' is cut');
      return part;
    };
    const [change, rating, rank] = ['.oc-change', '.oc-rating', '.oc-contest-quiet'].map(seen);
    const middle = (part) => (box(part).top + box(part).bottom) / 2;
    if (!meta && row.closest('table').offsetWidth >= 560) {
      const single = line && !outcome ? line : !line && outcome ? outcome : null;
      if (single && Math.abs(middle(single) - middle(row)) > 2) faults.push('the one line is ' + (middle(single) - middle(row)) + ' px off the middle');
    }
    const height = box(row).height;
    const results = row.querySelectorAll('.oc-contest-result, .oc-contest-meta__rank');
    for (const part of results) part.style.display = 'none';
    if (box(row).height < height) faults.push('the row grew by ' + (height - box(row).height) + ' px');
    for (const part of results) part.style.removeProperty('display');
    return {
      letters: letters.map((part) => words(part) + (part.dataset.state ? ':' + part.dataset.state : '')).join(' '),
      links: letters.filter((part) => part.dataset.state).every((part) => /^\\/contest\\/\\d+(\\/problem\\/\\w+)?$/.test(part.getAttribute('href')) && part.getAttribute('href').endsWith('/problem/' + words(part)) !== words(part).startsWith('+')),
      labels: letters.map((part) => part.getAttribute('aria-label')).join('; '),
      change: words(change), rating: words(rating), rank: words(rank), words: words(outcome),
      lefts: meta ? [] : [change, rating, rank].map((part) => part ? Math.round(box(part).left * 10) / 10 : 0),
      faults,
    };
  };
  return {
    list: box(document.querySelector('[data-oc-contest-table="past"]')).width,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    rows: rows.slice(0, ${String(CASES.length)}).map(read),
    untouched: rows.slice(${String(CASES.length)}).filter((row) => row.querySelector('.oc-contest-letters')).length,
  };
})()`;

/** Drags the head of the column `name` to the place of the head at `to`, and says where it was. */
async function moveColumn(page: Page, name: string, to: number): Promise<number> {
  const from = await page.evaluate(
    ([column, target]) => {
      const row = document.querySelector('tr[data-oc-contest-row="past"]')!.closest('table')!.rows[0]!;
      const heads = [...row.children] as HTMLElement[];
      const at = heads.findIndex((head) => head.dataset.ocCol === column);
      const dataTransfer = new DataTransfer();
      for (const [head, type] of [
        [at, 'dragstart'],
        [target, 'dragover'],
        [target, 'drop'],
        [at, 'dragend'],
      ] as const)
        heads[head]!.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
      return at;
    },
    [name, to] as const,
  );
  await page.waitForTimeout(150);
  return from;
}

/** Hides or shows a column with the shortcut of Codeforces. */
async function toggleColumn(page: Page, name: string): Promise<void> {
  await page.evaluate((column) => {
    const row = document.querySelector('tr[data-oc-contest-row="past"]')!.closest('table')!.rows[0]!;
    row
      .querySelector(`[data-oc-col="${column}"]`)!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true, altKey: true }));
  }, name);
  await page.waitForTimeout(150);
}

/** The names of the cells that the first past contest shows, in their order; `-` stands before a hidden one. */
const columnsOf = (page: Page): Promise<string[]> =>
  page
    .locator('tr[data-oc-contest-row="past"]')
    .first()
    .locator('> td')
    .evaluateAll((cells) =>
      cells.map(
        (cell) =>
          `${(cell as HTMLElement).style.display === 'none' ? '-' : ''}${(cell as HTMLElement).dataset.ocCol ?? ''}`,
      ),
    );

/** The "You" cell in another place, or beside a hidden column, says the same (D233). */
async function judgeMovedColumns(
  page: Page,
  where: string,
  report: (where: string, faults: readonly string[]) => void,
  out?: string,
): Promise<void> {
  const last = await page.locator('tr[data-oc-contest-row="past"]').first().locator('> td').count();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [name, to] of [
      ['state', 0],
      ['state', 1],
      ['state', last - 1],
      ['name', last - 1],
      ['action', 0],
    ] as const) {
      const from = await moveColumn(page, name, to);
      const seen = await lookAt(page, width);
      const isMoved = (await columnsOf(page))[to] === name;
      report(`${where}, "${name}" moved to ${String(to)}, ${String(width)} px`, [
        ...(isMoved ? [] : ['the column did not move']),
        ...faultsOf(seen, width, false),
      ]);
      if (out && name === 'state' && to === 1)
        await page.screenshot({
          path: join(out, `moved-${where.replace(/\W+/g, '-')}-${String(width)}.png`),
          // Codeforces shows a tip after each drag.
          style: '#jGrowl { display: none !important }',
        });
      await moveColumn(page, name, from);
    }
    for (const name of ['start', 'writers', 'action']) {
      await toggleColumn(page, name);
      const seen = await lookAt(page, width);
      const isHidden = (await columnsOf(page)).includes(`-${name}`);
      report(`${where}, "${name}" hidden, ${String(width)} px`, [
        ...(isHidden ? [] : ['the column is not hidden']),
        ...faultsOf(seen, width, false),
      ]);
      await toggleColumn(page, name);
    }
    report(`${where}, every column back, ${String(width)} px`, faultsOf(await lookAt(page, width), width, false));
  }
}

async function lookAt(page: Page, width: number): Promise<Seen> {
  await page.setViewportSize({ width, height: 1000 });
  await page.evaluate('new Promise((done) => setTimeout(() => requestAnimationFrame(() => done()), 150))');
  return page.evaluate<Seen>(SEEN);
}

function faultsOf({ list, sideways, rows, untouched }: Seen, width: number, hidesRating: boolean): string[] {
  const found: string[] = [];
  if (sideways > 0) found.push(`the page scrolls sideways by ${String(sideways)} px`);
  if (untouched) found.push(`${String(untouched)} contests that the person never touched have letters`);
  for (const [i, own] of CASES.entries()) {
    const row = rows[i];
    const say = (fault: string): number => found.push(`${own.what}: ${fault}`);
    if (!row) {
      say('no row');
      continue;
    }
    for (const fault of row.faults) say(fault);
    const wanted = isNarrow(list) ? own.narrow : own.wide;
    // On a phone the tiles are wider, and the count goes first.
    const seen = width === PHONE ? row.letters.replace(/ \d+\/\d+$/, '') : row.letters;
    if (seen !== (width === PHONE ? wanted.replace(/ \d+\/\d+$/, '') : wanted)) say(`shows "${row.letters}"`);
    if (!row.links) say('a letter leads to another place');
    if (/rating|\b1700\b/.test(row.labels) === !hidesRating && own.wide) continue;
    if (own.wide) say(hidesRating ? 'a letter tells its rating' : 'no letter tells its rating');
  }
  for (const [i, { rating, run, what }] of CASES.entries()) {
    const row = rows[i];
    if (!row) continue;
    const rank = rating ? `Rank ${rating[2].toLocaleString('en-US')}` : '';
    const delta = rating ? rating[1] - rating[0] : 0;
    const wanted = !rating
      ? run === 'VIRTUAL'
        ? /^(· )?Virtual$/
        : /^$/
      : hidesRating
        ? new RegExp(`^(· )?${rank}$`)
        : new RegExp(`^(· )?\\${delta < 0 ? '-' : '+'}${String(Math.abs(delta))}${String(rating[1])}( · )?${rank}$`);
    if (!wanted.test(row.words)) found.push(`${what}: the result says "${row.words}"`);
    if (rating && !hidesRating && (!row.change || !row.rating)) found.push(`${what}: the change or the rating is cut`);
    if (rating && !hidesRating && !isNarrow(list) && !row.rank) found.push(`${what}: no rank`);
  }
  const shown = rows.filter(({ change }) => change).map(({ lefts }) => lefts.join(', '));
  if (new Set(shown).size > 1) found.push(`the parts of the result start at ${[...new Set(shown)].join(' and ')} px`);
  return found;
}

/** Judges the letters in one theme and gives each page to `report` with what is wrong with it. */
export async function judgeLetters(
  context: BrowserContext,
  theme: string,
  report: (where: string, faults: readonly string[]) => void,
  out?: string,
): Promise<void> {
  // The real problems of these contests would join the invented ones.
  await context.route('**/api/problemset.problems*', (route) =>
    route.fulfill({ json: { status: 'OK', result: { problems: [], problemStatistics: [] } } }),
  );
  const first = await open(context, 'board', theme);
  const ids = await first
    .locator('tr[data-oc-contest-row="past"]')
    .evaluateAll((rows) => rows.map((row) => Number((row as HTMLElement).dataset.contestid)));
  await importInto(first, { type: 'oc-dev-import', local: storageOf(ids) }, 'oc-dev-import-ok');
  await first.close();

  for (const view of ['board', 'lineup']) {
    const page = await open(context, view, theme);
    await page.waitForSelector('.oc-contest-letters', { timeout: 10_000 }).catch(() => undefined);
    for (const width of WIDTHS) {
      const seen = await lookAt(page, width);
      report(`letters, ${view}, ${theme}, ${String(width)} px`, faultsOf(seen, width, false));
      if (out) {
        await page
          .locator('tr[data-oc-contest-row="past"]')
          .first()
          .evaluate((row) => {
            scrollTo(0, row.getBoundingClientRect().top + scrollY - 160);
          });
        await page.waitForTimeout(150);
        await page.screenshot({ path: join(out, `letters-${view}-${theme}-${String(width)}.png`) });
      }
    }
    await judgeMovedColumns(page, `letters, ${view}, ${theme}`, report, out);
    if (view === 'board') {
      await importInto(
        page,
        { type: 'oc-dev-settings', patch: { ratingDisplay: 'hidden', revealAfterSolve: false } },
        'oc-dev-settings-ok',
      );
      for (const width of [1440, PHONE])
        report(
          `letters, hidden ratings, ${theme}, ${String(width)} px`,
          faultsOf(await lookAt(page, width), width, true),
        );
      await importInto(page, { type: 'oc-dev-settings', patch: { ratingDisplay: 'shown' } }, 'oc-dev-settings-ok');
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.evaluate(() => document.querySelector<HTMLElement>('.oc-contest-letters > .oc-mark')?.focus());
      await page.keyboard.press('ArrowRight');
      const focused = await page.evaluate(() => document.activeElement?.textContent.slice(0, 20));
      report(`letters, keys, ${theme}`, focused === 'B' ? [] : [`ArrowRight goes to "${String(focused)}"`]);
      await page.locator('.oc-contest-letters > .oc-mark').first().hover();
      const card = await page
        .locator('.oc-hovercard:popover-open', { hasText: 'Lab problem A' })
        .waitFor({ timeout: 5000 })
        .then(
          () => [],
          () => ['no card about the problem opens on a letter'],
        );
      report(`letters, hover card, ${theme}`, card);
    }
    await page.close();
  }
  for (const [view, isSignedIn] of [
    ['board', false],
    ['table', true],
  ] as const) {
    const page = await open(context, view, theme, isSignedIn);
    await page.waitForTimeout(1500);
    const letters = await page.locator('.oc-contest-letters:visible').count();
    report(
      `letters, ${view}, ${isSignedIn ? 'signed in' : 'signed out'}, ${theme}`,
      letters ? [`${String(letters)} rows have letters`] : [],
    );
    await page.close();
  }
}
