/**
 * Checks the problem list of a contest in windows of 390 and 360 px, in a running and in a finished round. A row is
 * at most 60 px high while the round runs (two lines), and 82 px after it (three lines). Then it writes the longest
 * texts into the rows: they may take a fourth line, up to 104 px. No text is cut or wraps inside a part, and "Upsolve"
 * stands beside its result. Nothing stands past the right edge. The answers of the jury under the list need no scrolling
 * to the side and are not cut, also with a word longer than the window. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/problem-list-narrow.mts <lab build> [folder for pictures]
 */
import { join } from 'node:path';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { withRoundRunning } from '../derived-round';
import { labOrigin } from '../paths';

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const CONTEST = 2294;
const HIGHEST = { running: 60, finished: 82, longest: 104 };
const LONG_NAME = 'Strange Requests of the Very Long Named Problem With Permutations and Trees (hard version)';
const fails: string[] = [];

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 390, height: 844 }, scale: 2, keepProfile: false });
try {
  for (const width of [390, 360])
    for (const round of ['running', 'finished'] as const) {
      const { page } = await openLabPage(lab.context, `/contest/${String(CONTEST)}`, 'overclock-dark', async (tab) => {
        if (round === 'finished') return;
        const session = await lab.context.newCDPSession(tab);
        await session.send('Network.enable');
        await session.send('Network.setBypassServiceWorker', { bypass: true });
        await tab.route(
          (url) => url.origin === labOrigin() && url.pathname === `/contest/${String(CONTEST)}`,
          async (route) => {
            if (route.request().resourceType() !== 'document') return route.fallback();
            const response = await route.fetch();
            return route.fulfill({ response, body: withRoundRunning(await response.text(), CONTEST) });
          },
        );
      });
      await page.setViewportSize({ width, height: 844 });
      await page.locator('table.problems[data-oc-problem-columns]').waitFor();
      await page.waitForTimeout(1500);
      const { heights, past } = await page.evaluate(() => ({
        heights: [...document.querySelectorAll('table.problems tr:has(> td)')].map((row) =>
          Math.round(row.getBoundingClientRect().height),
        ),
        past: document.documentElement.scrollWidth - innerWidth,
      }));
      const where = `${round} at ${String(width)} px`;
      console.log(where, JSON.stringify({ heights, past }));
      if (out) await page.screenshot({ path: join(out, `problem-list-${round}-${String(width)}.png`) });
      if (!heights.length) fails.push(`${where}: no rows`);
      if (heights.some((height) => height > HIGHEST[round])) fails.push(`${where}: a row is too high`);
      if (past > 0) fails.push(`${where}: the page is ${String(past)} px too wide`);
      const answers = await page.evaluate(() => {
        const table = document.querySelector('table.problem-questions-table');
        const texts = [...document.querySelectorAll('.question-response > code')];
        if (!table?.parentElement || !texts[0]) throw new Error('no answers of the jury on the page');
        texts[0].append(` ${'a_1+'.repeat(30)}`);
        const room = table.parentElement.getBoundingClientRect();
        return {
          sideways: table.parentElement.scrollWidth - table.parentElement.clientWidth,
          cut: texts.filter((text) => {
            const words = document.createRange();
            words.selectNodeContents(text);
            const box = words.getBoundingClientRect();
            const cell = text.closest('td')?.getBoundingClientRect();
            return (
              !cell || box.right > room.right || box.bottom > cell.bottom || getComputedStyle(text).hyphens === 'auto'
            );
          }).length,
        };
      });
      console.log(where, 'answers of the jury', JSON.stringify(answers));
      if (answers.sideways > 0) fails.push(`${where}: the answers scroll ${String(answers.sideways)} px to the side`);
      if (answers.cut) fails.push(`${where}: ${String(answers.cut)} answers are cut or break inside their words`);
      if (round === 'finished') {
        const long = await page.evaluate(() => {
          document.documentElement.classList.remove('oc-hide-rating');
          const texts: readonly (readonly [string, string, string])[] = [
            ['Solved at 4:58', '+12', '123 min, 45 slower'],
            ['12 wrong tries', '', 'Upsolve'],
            ['Solved outside this run', '12 wrong tries in it', ''],
            ['Upsolved 11 months ago', '', ''],
            ['Solved at 12:58', '+12', '123 min, 45 slower'],
            ['Not tried', '', 'Upsolve'],
          ];
          const rows = [...document.querySelectorAll<HTMLTableRowElement>('table.problems tr:has(> td)')];
          for (const [i, [verdict, tries, pace]] of texts.entries()) {
            const row = rows[i];
            const result = row?.querySelector('.oc-debrief__result');
            const beside = row?.querySelector('.oc-debrief-pace');
            const count = row?.querySelector('.oc-incontest');
            const line = count?.querySelector('.oc-incontest-line');
            if (!result || !beside || !count || !line) throw new Error(`row ${String(i)} has no debrief or no count`);
            result.innerHTML =
              `<span class="oc-debrief__verdict">${verdict}</span>` +
              (tries && `<span class="oc-debrief__tries">${tries}</span>`);
            // The button of the feature itself stays where there is one.
            if (pace !== 'Upsolve') beside.innerHTML = pace && `<span class="oc-debrief-pace__words">${pace}</span>`;
            count.classList.remove('oc-incontest--none');
            count.setAttribute('data-oc-room', '13,303 in contest \u00b7 100%');
            line.innerHTML =
              '<b>13,303</b><span>in contest</span><span class="oc-incontest-end"><span>\u00b7</span><span>100%</span></span>';
          }
          return texts.map(([verdict, , pace], i) => {
            const row = rows[i];
            if (!row) throw new Error('no row');
            const room = row.getBoundingClientRect();
            const parts = [
              ...row.querySelectorAll(
                '.oc-debrief__result > *, .oc-debrief-pace > *, .oc-incontest-line, td .oc-solvers',
              ),
            ].map((part) => ({ words: part.textContent.trim(), box: part.getBoundingClientRect() }));
            const cut = parts.filter(
              ({ box }) =>
                box.left < room.left || box.right > room.right - 15 || box.bottom > room.bottom || box.height > 24,
            );
            const crossing = parts.filter(({ box }, a) =>
              parts.some(
                (other, b) =>
                  b > a &&
                  box.left < other.box.right &&
                  other.box.left < box.right &&
                  box.top < other.box.bottom - 1 &&
                  other.box.top < box.bottom - 1,
              ),
            );
            const button = row.querySelector('.oc-debrief__upsolve')?.getBoundingClientRect();
            const words = row.querySelector('.oc-debrief__verdict')?.getBoundingClientRect();
            return {
              verdict,
              height: Math.round(room.height),
              bad: [...cut, ...crossing].map((part) => part.words),
              isButtonAlone: pace === 'Upsolve' && (!button || !words || Math.abs(button.top - words.top) > 6),
            };
          });
        });
        const longPast = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        console.log(where, 'longest texts', JSON.stringify({ long, past: longPast }));
        if (out) await page.screenshot({ path: join(out, `problem-list-long-${String(width)}.png`) });
        for (const { verdict, height, bad, isButtonAlone } of long) {
          if (height > HIGHEST.longest) fails.push(`${where}: the row of "${verdict}" is ${String(height)} px high`);
          if (bad.length) fails.push(`${where}: "${bad.join('", "')}" is cut or covered`);
          if (isButtonAlone) fails.push(`${where}: "Upsolve" is not beside "${verdict}"`);
        }
        if (longPast > 0) fails.push(`${where}: the longest texts make the page too wide`);
        const named = await page.evaluate((name) => {
          const link = document.querySelector('table.problems td[data-oc-col="name"] a');
          if (!link) return false;
          link.textContent = name;
          const cell = link.closest('td')?.getBoundingClientRect();
          const box = link.getBoundingClientRect();
          return !!cell && box.right <= cell.right + 1 && document.documentElement.scrollWidth <= innerWidth;
        }, LONG_NAME);
        if (!named) fails.push(`${where}: a long name is cut`);
      }
      await page.close();
    }
} finally {
  await lab.close();
}
console.log(JSON.stringify({ ok: fails.length === 0, build, fails }));
process.exit(fails.length ? 1 : 0);
