/**
 * In a problem list the tags of every row start on one line, whatever the length of the name, and stay inside their
 * cell. A name is cut before its tags and never runs into them. Exits with an error when a rule breaks, and when no
 * long name was seen.
 *
 * pnpm exec tsx tools/lab/checks/problem-tags-line.mts <lab build> [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { ensureMirror, launchLab, openLabPage } from '../browser';

const PATHS = ['/problemset', '/problemset/page/2', '/problemset?tags=greedy'];
const WIDTHS = [1672, 1440, 1319, 1120, 360];
const THEMES = ['overclock-dark', 'overclock-light'];

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (options.out) mkdirSync(options.out, { recursive: true });

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 1000 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
const faults: string[] = [];
let rowsSeen = 0;
let longNames = 0;

for (const theme of THEMES)
  for (const path of PATHS)
    for (const reading of ['narrow', 'wide']) {
      const { page } = await openLabPage(lab.context, `${path}#oc-reading=${reading}`, theme);
      await page.locator('table.problems [data-oc-row-tags]').first().waitFor();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 1000 });
        // The tags are fitted in the frame after the resize.
        await page.waitForTimeout(300);
        const rows = await page.evaluate(() =>
          [...document.querySelectorAll('table.problems td > [data-oc-row-tags]')].flatMap((tags) => {
            const name = tags.parentElement?.firstElementChild;
            const cell = tags.parentElement?.getBoundingClientRect();
            if (!name || !cell || !tags.getClientRects().length) return [];
            const box = tags.getBoundingClientRect();
            const nameBox = name.getBoundingClientRect();
            return {
              text: name.textContent.trim().slice(0, 40),
              start: box.left,
              overflow: box.right - cell.right,
              gap: box.left - nameBox.right,
              middles: Math.abs((box.top + box.bottom - nameBox.top - nameBox.bottom) / 2),
              long: name.scrollWidth > name.clientWidth,
            };
          }),
        );
        const where = `${theme} ${path} ${reading} ${String(width)}`;
        if (!rows.length) faults.push(`${where}: no row with tags`);
        const start = Math.min(...rows.map((row) => row.start));
        for (const row of rows) {
          rowsSeen += 1;
          if (row.long) longNames += 1;
          if (row.start - start > 0.5)
            faults.push(`${where}: the tags of "${row.text}" start ${String(Math.round(row.start - start))} px late`);
          if (row.overflow > 0.5) faults.push(`${where}: the tags of "${row.text}" leave their cell`);
          if (row.gap < 8)
            faults.push(`${where}: "${row.text}" ends ${String(Math.round(row.gap))} px before its tags`);
          if (row.middles > 3) faults.push(`${where}: the tags of "${row.text}" are not on the line of the name`);
        }
        if (options.out && path === '/problemset')
          await page.screenshot({ path: join(options.out, `${theme}-${reading}-${String(width)}.png`) });
      }
      await page.close();
    }
await lab.close();

if (!longNames) faults.push('no name was long enough to be cut');
console.log(`${String(rowsSeen)} rows, ${String(longNames)} cut names, ${String(faults.length)} faults`);
for (const fault of faults.slice(0, 20)) console.log(`  ${fault}`);
if (faults.length) process.exitCode = 1;
