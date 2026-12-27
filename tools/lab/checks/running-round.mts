/**
 * Checks the pages of a contest while its round runs (D247), in Dark, Light and Classic at 1440 and 360 px. The problem
 * list has one solved number per problem, the problem page leads to nobody else's code, and the standings card offers no
 * virtual contest, says only that the person is not in the standings, and has equal space over and under its words.
 *
 * pnpm exec tsx tools/lab/checks/running-round.mts <lab build> [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { withoutOwnRow, withRoundRunning } from '../derived-round';
import { labOrigin } from '../paths';

const CONTEST = 2294;
const base = `/contest/${String(CONTEST)}`;
const PAGES = {
  contest: base,
  problem: `${base}/problem/A`,
  standings: `${base}/standings`,
  friends: `${base}/standings/friends/true`,
};
const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 1440, height: 900 }, scale: 1, keepProfile: false });
await lab.context.addInitScript('globalThis.__name = (f) => f');
const faults: string[] = [];
let judged = 0;

async function judge(name: keyof typeof PAGES, theme: string): Promise<void> {
  const { page } = await openLabPage(lab.context, PAGES[name], theme, async (tab) => {
    const session = await lab.context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    // The standings card reads the friends standings by itself, so those are changed as well as the page.
    await tab.route(
      (url) => url.origin === labOrigin() && Object.values(PAGES).includes(url.pathname),
      async (route) => {
        const answer = await route.fetch();
        const html = withRoundRunning(await answer.text(), CONTEST);
        const isStandings = new URL(route.request().url()).pathname.includes('/standings');
        return route.fulfill({ response: answer, body: isStandings ? withoutOwnRow(html) : html });
      },
    );
  });
  if (name === 'problem') await page.locator('.oc-solutions').waitFor();
  if (name === 'standings' || name === 'friends') await page.locator('.oc-stand:not([aria-busy])').waitFor();
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(400);
    const found = await page.evaluate((on) => {
      const wrong: string[] = [];
      const text = (selector: string): string =>
        document.querySelector<HTMLElement>(selector)?.innerText.replace(/\s+/g, ' ').trim() ?? '';
      if (on === 'contest') {
        if (!document.querySelector('table.problems a[title*="Participants"]')) wrong.push('no solved number');
        const second = document.querySelectorAll('.oc-incontest').length;
        if (second) wrong.push(`${String(second)} problems have a second solved number`);
      }
      if (on === 'problem') {
        const box = document.querySelector('.oc-solutions');
        const others =
          box?.querySelectorAll('a[href*="/status"], [data-list="friends"], [data-list="top"]').length ?? 0;
        if (others) wrong.push(`${String(others)} ways to the code of other people`);
        if (!/Friends standings/.test(text('.oc-solutions'))) wrong.push('no friends standings');
      }
      if (on === 'standings' || on === 'friends') {
        const card = document.querySelector('.oc-stand');
        if (card?.querySelector('a[href$="/virtual"]')) wrong.push('the card offers a virtual contest');
        if (text('.oc-st-me') !== 'You You are not in the standings.')
          wrong.push(`the card says "${text('.oc-st-me')}"`);
        const inner = [...(card?.children ?? [])].map((part) => part.getBoundingClientRect());
        const frame = card?.getBoundingClientRect();
        if (frame && inner.length) {
          const over = Math.min(...inner.map((part) => part.top)) - frame.top;
          const under = frame.bottom - Math.max(...inner.map((part) => part.bottom));
          if (Math.abs(over - under) > 2)
            wrong.push(
              `the card has ${String(Math.round(over))} px over its words and ${String(Math.round(under))} under`,
            );
        }
      }
      return wrong;
    }, name);
    judged++;
    faults.push(...found.map((fault) => `${name} ${theme} ${String(width)}: ${fault}`));
    if (out) await page.screenshot({ path: join(out, `${name}-${theme}-${String(width)}.png`) });
  }
  await page.close();
}

const themes = ['overclock-dark', 'overclock-light', 'classic'];
await Promise.all(
  (Object.keys(PAGES) as (keyof typeof PAGES)[]).map(async (name) => {
    for (const theme of themes) await judge(name, theme);
  }),
);
await lab.close();
for (const fault of faults) console.error(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
