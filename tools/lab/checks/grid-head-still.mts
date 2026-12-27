/**
 * Checks the Grid on the Contests page (D175): its head, and the counts of split problems that are partly solved. The answer with the submissions is held back until the page
 * stands, then it comes: the first row must keep its place, the line over the grid must stay one whole line, and no
 * row may start left of the words over the grid. The count of a split ("1/2") must stand centred inside its cell, and
 * the marks of its parts must fit theirs. Run for three made up accounts at four widths; exits with an error
 * when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/grid-head-still.mts <lab build> [folder for pictures]
 */
import { join } from 'node:path';

import type { Page, Route } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const WIDTHS = [1440, 1280, 1024, 360];
const ACCOUNTS = ['two here', 'none here', 'most here'] as const;
const ELSEWHERE = 1234;

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const submission = (contestId: number, index: string, id: number): unknown => ({
  id,
  contestId,
  creationTimeSeconds: 1_700_000_000 + id,
  relativeTimeSeconds: 3000,
  problem: { contestId, index, name: `${String(contestId)}${index}`, type: 'PROGRAMMING', tags: [] },
  author: { contestId, members: [{ handle: 'me' }], participantType: 'CONTESTANT', ghost: false },
  programmingLanguage: 'C++20 (GCC 13-64)',
  verdict: 'OK',
  testset: 'TESTS',
  passedTestCount: 5,
  timeConsumedMillis: 0,
  memoryConsumedBytes: 0,
});

interface Solved {
  readonly id: number;
  readonly index: string;
}

/** `splits` holds every part but the last of each split problem that is drawn. */
function submissionsOf(
  account: (typeof ACCOUNTS)[number],
  onPage: readonly number[],
  splits: readonly Solved[],
): unknown[] {
  const here = account === 'two here' ? onPage.slice(5, 7) : account === 'most here' ? onPage.slice(0, 98) : [];
  const letters = account === 'most here' ? 'ABC' : 'ABCDE';
  const elsewhere = Array.from({ length: ELSEWHERE }, (_, i) => i + 1).filter((id) => !onPage.includes(id));
  return [
    ...here.flatMap((id) => [...letters].map((index) => ({ id, index }))),
    ...(account === 'most here' ? splits : []),
    ...elsewhere.map((id) => ({ id, index: 'A' })),
  ]
    .map(({ id, index }, i) => submission(id, index, i + 1))
    .toReversed();
}

const measure = (page: Page) =>
  page.evaluate(() => {
    const grid = document.querySelector('.oc-contest-grid');
    const lead = grid?.querySelector('.oc-contest-grid__lead');
    const row = grid?.querySelector('.oc-contest-grid__row:not([hidden])');
    if (!lead?.firstElementChild || !row) return null;
    // The text itself: a box can start left of its first letter.
    const text = document.createRange();
    text.selectNodeContents(lead.firstElementChild);
    const bottoms = [...text.getClientRects()].map(({ bottom }) => bottom);
    const lefts = [...(grid?.querySelectorAll('.oc-contest-grid__row > .oc-contest-emblem') ?? [])].map(
      (mark) => mark.getBoundingClientRect().left,
    );
    return {
      top: row.getBoundingClientRect().top + scrollY,
      words: (lead as HTMLElement).innerText.replaceAll(/\s+/g, ' '),
      // The big numbers and the words end within a few pixels of each other on one line.
      isWrapped: Math.max(...bottoms) - Math.min(...bottoms) > 10,
      isCut: [...lead.children].some((part) => part.scrollWidth > part.clientWidth + 1),
      isOver: lead.scrollWidth > lead.clientWidth + 1,
      titleLeft: text.getBoundingClientRect().left,
      rowLefts: [...new Set(lefts)],
    };
  });

/** Every part but the last of each split problem that is drawn. */
const partsToSolve = (page: Page): Promise<Solved[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('.oc-contest-grid__split')].flatMap((split) =>
      [...split.querySelectorAll('.oc-contest-grid__cell:not(.oc-contest-grid__joined)')]
        .slice(0, -1)
        .flatMap((part) => {
          const [, id, index] = /\/contest\/(\d+)\/problem\/(\w+)/.exec(part.getAttribute('href') ?? '') ?? [];
          return id && index ? [{ id: Number(id), index }] : [];
        }),
    ),
  );

/**
 * What is wrong with the splits that show. A phone draws a split as one cell with a count. The page holds few part
 * counts, so the others are written into one of its cells.
 */
const splitFaults = (page: Page, isPhone: boolean): Promise<string[]> =>
  page.evaluate((hasCounts) => {
    const faults: string[] = [];
    const seen = (node: Element): boolean => node.getClientRects().length > 0;
    const checkCount = (count: Element): void => {
      const cell = count.parentElement?.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(count);
      const text = range.getBoundingClientRect();
      if (!cell) return;
      if (text.left < cell.left || text.right > cell.right || text.top < cell.top || text.bottom > cell.bottom)
        faults.push(`${count.textContent} sticks out of its cell`);
      const x = Math.abs((text.left + text.right - cell.left - cell.right) / 2);
      const y = Math.abs((text.top + text.bottom - cell.top - cell.bottom) / 2);
      if (x > 1 || y > 1) faults.push(`${count.textContent} is ${x.toFixed(1)} and ${y.toFixed(1)} px off centre`);
    };
    const counts = [...document.querySelectorAll('.oc-contest-grid__share')].filter(seen);
    if (hasCounts && !counts.length) return ['no partly solved split shows a count'];
    if (!hasCounts && counts.length) faults.push('a count shows beside the parts it counts');
    for (const count of counts) checkCount(count);
    const [count] = counts;
    const split = count?.closest<HTMLElement>('.oc-contest-grid__split');
    if (count && split) {
      const was = [split.dataset.parts, count.textContent] as const;
      for (const share of ['1/2', '1/3', '2/3', '1/4', '3/4', '4/5', '6/7', '9/10', '13/14']) {
        split.dataset.parts = share.split('/')[1];
        count.textContent = share;
        checkCount(count);
      }
      [split.dataset.parts, count.textContent] = was;
    }
    for (const part of [...document.querySelectorAll('.oc-contest-grid__split > .oc-contest-grid__cell')].filter(
      seen,
    )) {
      const mark = getComputedStyle(part, '::before');
      if (mark.content !== 'none' && parseFloat(mark.width) > part.getBoundingClientRect().width)
        faults.push(`the mark of ${part.getAttribute('aria-label') ?? ''} is wider than its cell`);
    }
    return [...new Set(faults)];
  }, isPhone);

/** Empties the stored submissions of the lab's user, through the bridge of a lab build. */
const forget = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const handle = document
      .querySelector('.lang-chooser a[href^="/profile/"]')
      ?.getAttribute('href')
      ?.split('/')
      .at(-1)
      ?.toLowerCase();
    return new Promise<void>((done) => {
      addEventListener('message', ({ data }: MessageEvent<{ type?: string } | null>) => {
        if (data?.type === 'oc-dev-import-ok') done();
      });
      postMessage({ type: 'oc-dev-import', local: { [`cache:user3:${handle ?? ''}`]: null } }, '*');
    });
  });

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 1440, height: 900 }, scale: 1, keepProfile: false });
const fails: string[] = [];
let held: Route[] = [];
try {
  // Names of functions that a build step adds to code sent to the page.
  await lab.context.addInitScript('globalThis.__name = (f) => f');
  const { page } = await openLabPage(lab.context, '/contests#oc-contests=grid', 'overclock-light');
  // Only now: a lab page counts as open once every request is answered.
  await lab.context.route('**/api/user.status*', (route) => {
    held.push(route);
  });
  const address = page.url();
  for (const account of ACCOUNTS) {
    for (const width of WIDTHS) {
      const name = `${account}, ${String(width)} px`;
      await page.setViewportSize({ width, height: width < 700 ? 800 : 900 });
      await forget(page);
      for (const route of held) await route.abort().catch(() => undefined);
      held = [];
      await page.goto('about:blank');
      await page.goto(address);
      await page.waitForSelector('.oc-contest-grid__row');
      const until = Date.now() + 30_000;
      while (!held.length && Date.now() < until) await page.waitForTimeout(100);
      await page.waitForTimeout(1500);
      const before = await measure(page);
      const onPage = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.oc-contest-grid__row')].map((row) => Number(row.dataset.contest)),
      );
      const body = JSON.stringify({ status: 'OK', result: submissionsOf(account, onPage, await partsToSolve(page)) });
      for (const route of held) await route.fulfill({ contentType: 'application/json', body });
      held = [];
      await page
        .waitForFunction(
          () => !document.querySelector('.oc-contest-grid__lead')?.textContent.startsWith('Reading'),
          null,
          { timeout: 20_000 },
        )
        .catch(() => undefined);
      await page.waitForTimeout(1000);
      const after = await measure(page);
      if (out) await page.screenshot({ path: join(out, `${account.replace(' ', '-')}-${String(width)}.png`) });
      console.log(name, JSON.stringify({ before: before?.top, wasReading: before?.words, ...after }));
      if (!before?.words.startsWith('Reading') || !after || after.words.startsWith('Reading')) {
        fails.push(`${name}: the numbers did not arrive while the check looked`);
        continue;
      }
      if (account === 'most here')
        for (const fault of await splitFaults(page, width < 700)) fails.push(`${name}: ${fault}`);
      if (after.top !== before.top) fails.push(`${name}: the first row moved ${String(after.top - before.top)} px`);
      if (after.isWrapped) fails.push(`${name}: the line over the grid takes more than one line`);
      if (after.isCut || after.isOver) fails.push(`${name}: the line over the grid does not fit`);
      if (after.rowLefts.length !== 1) fails.push(`${name}: the rows start at ${after.rowLefts.join(' and ')} px`);
      if (after.rowLefts.some((left) => left < after.titleLeft - 1))
        fails.push(`${name}: a row starts left of the words over the grid`);
    }
  }
} finally {
  await lab.close();
}
console.log(JSON.stringify({ ok: fails.length === 0, build, fails }));
process.exit(fails.length ? 1 : 0);
