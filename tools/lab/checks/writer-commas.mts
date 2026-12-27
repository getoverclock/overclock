/**
 * Checks the writers under a contest name in Table (/contests), over many widths of the line: a comma never starts a line,
 * a handle is never split, one of 24 letters stays inside its cell, and a friend star stays beside its name. Three states: no stars, stars that come late, stars
 * that are stored. A late star moves no name. Exits with an error when a rule breaks, and when a state was never seen.
 *
 * pnpm exec tsx tools/lab/checks/writer-commas.mts <lab build> [folder for pictures]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { launchLab, openLabPage } from '../browser';

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (out) mkdirSync(out, { recursive: true });

const WINDOWS = [
  [1440, 900],
  [390, 844],
] as const;
const THEMES = ['overclock-dark', 'overclock-light'];
const STAR = 'oc-friend-mark';
const faults: string[] = [];

interface Lines {
  readonly names: number;
  readonly wraps: number;
  readonly stars: number;
  readonly skipped: number;
  readonly faults: readonly string[];
  /** Where each name starts, for every width of the line. */
  readonly places: readonly string[];
}

const linesOf = (page: Page): Promise<Lines> =>
  page.evaluate((star) => {
    const found = { names: 0, wraps: 0, stars: 0, skipped: 0, faults: [] as string[], places: [] as string[] };
    const subs = [...document.querySelectorAll<HTMLElement>('.contestList [data-oc-contest-sub]')].filter(
      (sub) => sub.querySelectorAll(':scope > a').length > 1 && sub.checkVisibility(),
    );
    // The longest handle Codeforces allows.
    const long = subs[0]?.querySelectorAll<HTMLElement>(':scope > a')[1];
    if (long) long.textContent = 'abcdefghijklmnopqrstuvwx';
    for (const width of [0, ...Array.from({ length: 50 }, (_, at) => 400 - at * 5)]) {
      for (const sub of subs) sub.style.setProperty('min-width', width ? `${String(width)}px` : '100%', 'important');
      for (const sub of subs) {
        const line = sub.getBoundingClientRect();
        for (const [at, link] of [...sub.querySelectorAll<HTMLElement>(':scope > a')].entries()) {
          const words = document.createRange();
          words.selectNodeContents(link);
          const name = words.getClientRects();
          const [first] = name;
          const end = Math.max(...[...name].map(({ right }) => right));
          const comma = link.getClientRects()[0];
          if (!first || !comma) continue;
          const where = `${link.textContent} at ${String(width || Math.round(line.width))} px`;
          found.names++;
          found.places.push(`${where}: ${(first.left - line.left).toFixed(1)}, ${(first.top - line.top).toFixed(1)}`);
          const cell = sub.closest('td')?.getBoundingClientRect();
          if (!width && cell && end > cell.right + 0.5)
            found.faults.push(`${where} ends ${(end - cell.right).toFixed(1)} px past its cell`);
          if (new Set([...name].map(({ bottom }) => Math.round(bottom))).size > 1)
            found.faults.push(`${where} is split`);
          if (first.top > line.top + first.height) found.wraps++;
          if (at && comma.left < line.left + 1 && first.left > line.left + 1)
            found.faults.push(`a comma starts the line of ${where}`);
          const mark = link.nextElementSibling;
          if (mark?.localName !== star) continue;
          found.stars++;
          // A late star falls to the next line when its name is wider than the line; no real line is that narrow (167 px).
          if (mark.hasAttribute('data-oc-late') && end - first.left > line.width) {
            found.skipped++;
            continue;
          }
          const drawn = mark.querySelector('svg')?.getBoundingClientRect();
          if (!drawn || Math.abs(drawn.left - end) > 4 || drawn.top > first.bottom || drawn.bottom < first.top)
            found.faults.push(`the star is not beside ${where}`);
        }
      }
    }
    for (const sub of subs) sub.style.removeProperty('min-width');
    return found;
  }, STAR);

const lab = await launchLab({ build, viewport: { width: 1440, height: 900 }, scale: 2, keepProfile: false });
try {
  for (const theme of THEMES)
    for (const [width, height] of WINDOWS) {
      const answer = Promise.withResolvers<undefined>();
      const { page } = await openLabPage(
        lab.context,
        '/contests#oc-contests=table',
        theme,
        async (tab) => {
          await tab.setViewportSize({ width, height });
          await tab.route(
            ({ pathname }) => pathname === '/friends',
            async (route) => {
              await answer.promise;
              const links = await tab.locator('[data-oc-contest-sub] > a').allTextContents();
              const rows = [...new Set(links)].map(
                (name) => `<tr><td><a class="rated-user">${name.trim()}</a></td></tr>`,
              );
              await route.fulfill({
                contentType: 'text/html',
                body: `<div id="pageContent"><table class="datatable">${rows.join('')}</table></div>`,
              });
            },
          );
        },
        { wait: 'quiet' },
      );
      const judge = async (state: string, hasStars: boolean): Promise<Lines> => {
        const lines = await linesOf(page);
        const where = `${theme} ${String(width)} px, ${state}`;
        console.log(`${where}: ${lines.names} names, ${lines.wraps} start a line, ${lines.stars} stars`);
        console.log(`${where}: ${lines.skipped} late stars not judged, their name is wider than its line`);
        if (!lines.wraps) faults.push(`${where}: no line of writers wraps`);
        if (hasStars !== lines.stars > 0) faults.push(`${where}: ${lines.stars} stars`);
        if (lines.faults.length)
          faults.push(`${where}: ${lines.faults.length} faults: ${lines.faults.slice(0, 4).join(' | ')}`);
        if (out) await page.screenshot({ path: join(out, `writers-${theme}-${String(width)}-${state}.png`) });
        return lines;
      };
      const before = await judge('no', false);
      answer.resolve(undefined);
      await page.locator(`[data-oc-contest-sub] > ${STAR}[data-oc-late]`).first().waitFor({ state: 'attached' });
      const late = await judge('late', true);
      const moved = before.places.filter((place, at) => place !== late.places[at]);
      if (moved.length)
        faults.push(
          `${theme} ${String(width)} px: late stars move ${moved.length} names: ${moved.slice(0, 4).join(' | ')}`,
        );
      await page.reload();
      await page.locator(`[data-oc-contest-sub] > ${STAR}:not([data-oc-late])`).first().waitFor({ state: 'attached' });
      await page.waitForTimeout(1000);
      await judge('stored', true);
      await page.evaluate(() => {
        localStorage.removeItem('oc-friend-list');
      });
      await page.close();
    }
} finally {
  await lab.close();
}
for (const fault of faults) console.log(`FAULT ${fault}`);
console.log(`${faults.length} faults`);
if (faults.length) process.exitCode = 1;
