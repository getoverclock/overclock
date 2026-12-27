/**
 * The hover card of a letter in the past contests of Lineup and Board (D304), on the first and the last row. While the
 * API answers 429 the card shows at once what is stored: the name, the rating and "Solved", with one line and no grey
 * ones. It never covers its own row, a slow pointer reaches it across the row, and it fills beside the pointer when
 * Codeforces answers again.
 */
import { join } from 'node:path';

import type { BrowserContext, Locator, Page } from 'playwright';

import { importInto, open, storageOf } from './contest-letters';

const SCREENS = [
  [1440, 900],
  [1366, 768],
  [1536, 730],
  [390, 844],
] as const;
const REST_LINE = 'More details when Codeforces answers again.';
/** Well under the rest of a view, 3 s and more, so a card that waits for it is caught. */
const AT_ONCE_MS = 1200;
/** Longer than a card stays open once the pointer has left it and its link. */
const CLOSED_BY_MS = 400;
const SOLVERS = 1234;

type Report = (where: string, faults: readonly string[]) => void;

/** Puts the problem A of these contests into an answer of the problemset. */
export const problemsetWith = (ids: readonly number[]): object => ({
  status: 'OK',
  result: {
    problems: ids.map((contestId) => ({
      contestId,
      index: 'A',
      name: 'Lab problem A',
      type: 'PROGRAMMING',
      rating: 1700,
      tags: ['greedy', 'math'],
    })),
    problemStatistics: ids.map((contestId) => ({ contestId, index: 'A', solvedCount: SOLVERS })),
  },
});

/** Stores what the account did, with solved problems in the first and in the last row, and tells the contests. */
export async function storeOwnResults(context: BrowserContext, theme: string): Promise<number[]> {
  const page = await open(context, 'board', theme);
  const ids = await page
    .locator('tr[data-oc-contest-row="past"]')
    .evaluateAll((rows) => rows.map((row) => Number((row as HTMLElement).dataset.contestid)));
  const [first = 0, ...others] = ids;
  const stored = [first, others.at(-1) ?? 0, ...others.slice(0, -1)];
  await importInto(page, { type: 'oc-dev-import', local: storageOf(stored) }, 'oc-dev-import-ok');
  await page.close();
  return ids;
}

/** The letter A of the first or the last past contest, scrolled to the top or the bottom part of the window. */
export async function letterOf(page: Page, place: 'first' | 'last'): Promise<Locator> {
  const rows = page.locator('tr[data-oc-contest-row="past"]');
  const row = place === 'first' ? rows.first() : rows.last();
  const letter = row.locator('.oc-contest-letters > .oc-mark').first();
  // A row far down the page is drawn when it comes near the window.
  await row.scrollIntoViewIfNeeded();
  await letter.waitFor({ timeout: 10_000 });
  await row.evaluate((node, isLast) => {
    const { top, bottom } = node.getBoundingClientRect();
    scrollTo(0, scrollY + (isLast ? bottom - innerHeight + 24 : top - innerHeight / 3));
  }, place === 'last');
  await page.waitForTimeout(200);
  return letter;
}

async function judgeCard(page: Page, place: 'first' | 'last'): Promise<string[]> {
  const faults: string[] = [];
  const letter = await letterOf(page, place);
  const card = page.locator('.oc-hovercard:popover-open');
  await letter.hover();
  await page.waitForTimeout(AT_ONCE_MS);
  if (!(await card.count())) return ['no card opens at once'];
  const words = await card.innerText();
  for (const word of ['Lab problem A', '1700', 'Solved', REST_LINE])
    if (!words.includes(word)) faults.push(`the card does not say "${word}"`);
  if (await card.locator('.oc-skeleton').count()) faults.push('grey lines while nobody asks');
  const row = await letter.locator('xpath=ancestor::tr[1]').boundingBox();
  const from = await letter.boundingBox();
  const box = await card.boundingBox();
  if (!row || !from || !box) return [...faults, 'no place of the card'];
  if (box.y < row.y + row.height && box.y + box.height > row.y) faults.push('the card covers its own row');

  const isBelow = box.y > row.y;
  const x = from.x + from.width / 2;
  const [startY, endY] = [from.y + from.height / 2, isBelow ? box.y + 12 : box.y + box.height - 12];
  // Slower than the card takes to close, so only a kept way lets it arrive.
  for (let step = 1; step <= 10; step++) {
    await page.mouse.move(x, startY + ((endY - startY) * step) / 10);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(CLOSED_BY_MS);
  if (!(await card.count())) faults.push('the card closes on the way of the pointer from the letter');
  return faults;
}

/** Judges the card in one theme, all screens and both views, and then the answer that comes while it is open. */
export async function judgeLetterCard(
  context: BrowserContext,
  theme: string,
  report: Report,
  out?: string,
): Promise<void> {
  let isRefusing = true;
  let ids: readonly number[] = [];
  await context.route('**/api/**', (route) =>
    isRefusing
      ? route.fulfill({ status: 429, contentType: 'text/html', body: '<html>busy</html>' })
      : route.fulfill({
          json: route.request().url().includes('problemset.problems')
            ? problemsetWith(ids)
            : { status: 'FAILED', comment: 'not in this check' },
        }),
  );
  ids = await storeOwnResults(context, theme);
  for (const view of ['lineup', 'board']) {
    const page = await open(context, view, theme);
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height });
      for (const place of ['first', 'last'] as const) {
        report(`card, ${view}, ${theme}, ${String(width)} px, ${place} row`, await judgeCard(page, place));
        if (out) await page.screenshot({ path: join(out, `card-${view}-${theme}-${String(width)}-${place}.png`) });
        await page.mouse.move(5, 5);
        await page.waitForTimeout(CLOSED_BY_MS);
        if (await page.locator('.oc-hovercard:popover-open').count())
          report(`card, ${view}, ${theme}, ${String(width)} px, ${place} row`, [
            'the card stays after the pointer left',
          ]);
      }
    }
    await page.close();
  }

  // The last row, where the card stands above and grows upwards.
  const page = await open(context, 'lineup', theme);
  const card = page.locator('.oc-hovercard:popover-open');
  const faults = await judgeCard(page, 'last');
  if (!(await card.count())) {
    report(`card, answer, ${theme}`, [...faults, 'no card is open to fill']);
    await page.close();
    return;
  }
  const before = await card.boundingBox();
  isRefusing = false;
  const isFull = await card
    .getByText(SOLVERS.toLocaleString('en-US'))
    .waitFor({ timeout: 40_000 })
    .then(
      () => true,
      () => false,
    );
  if (!isFull) faults.push('the open card does not fill when Codeforces answers again');
  else {
    const after = await card.boundingBox();
    if (!before || !after || Math.abs(before.y + before.height - after.y - after.height) > 1)
      faults.push('the card moves away from the pointer when it fills');
    if ((await card.innerText()).includes(REST_LINE)) faults.push('the line stays after the answer');
  }
  report(`card, answer, ${theme}`, faults);
  if (out) await page.screenshot({ path: join(out, `card-answer-${theme}.png`) });
  await page.close();
}
