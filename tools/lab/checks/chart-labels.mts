/**
 * Under "Solved by rating" every bar has its rating written below, and no two labels touch. Opens a
 * strong and a new person's saved profile at several widths, picks a bar at each, and measures the labels. Exits
 * with an error when a label is missing, is smaller than 11 px, or two overlap.
 *
 * pnpm exec tsx tools/lab/checks/chart-labels.mts <lab build> [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { launchLab, openLabPage } from '../browser';
import { readFixtureIndex } from '../paths';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (options.out) mkdirSync(options.out, { recursive: true });

const WIDTHS = [1657, 1440, 1319, 1100, 768, 360];
const PATHS = ['/profile/tourist', `/profile/${readFixtureIndex().vars['low-handle']}`];
const faults: string[] = [];
let judged = 0;

const lab = await launchLab({ build, viewport: { width: 1440, height: 1000 }, scale: 1, keepProfile: false });
try {
  for (const [person, path] of PATHS.entries()) {
    const { page } = await openLabPage(lab.context, path, 'overclock-dark');
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 1000 });
      const chart = page.locator('.oc-pi .oc-bars');
      await chart.waitFor({ timeout: 30_000 });
      await chart.scrollIntoViewIfNeeded();
      for (const picked of [false, true]) {
        await page.waitForTimeout(400);
        if (picked) await page.locator('.oc-bars__col').nth(3).click();
        const { column, legendTop, labels } = await page.evaluate(() => {
          const columns = [...document.querySelectorAll<HTMLElement>('.oc-pi .oc-bars__col')];
          return {
            column: columns[0]?.getBoundingClientRect().width ?? 0,
            legendTop: document.querySelector('.oc-pi .oc-bars + .oc-legend')?.getBoundingClientRect().top ?? 0,
            labels: columns.map((element) => {
              const label = element.querySelector<HTMLElement>('.oc-bars__x');
              const box = label?.getBoundingClientRect();
              return {
                text: label?.textContent ?? '',
                isShown: !!label && getComputedStyle(label).visibility === 'visible',
                size: label ? parseFloat(getComputedStyle(label).fontSize) : 0,
                left: box?.left ?? 0,
                right: box?.right ?? 0,
                bottom: box?.bottom ?? 0,
              };
            }),
          };
        });
        const at = `person ${person + 1}, ${width} px${picked ? ', a bar picked' : ''}`;
        const shown = labels.filter(({ isShown }) => isShown);
        judged += labels.length;
        const small = shown.filter(({ size }) => size < 11);
        if (small.length) faults.push(`${at}: ${small.length} labels are smaller than 11 px`);
        if (shown.length !== labels.length)
          faults.push(`${at}: ${shown.length} of ${labels.length} labels in columns of ${Math.round(column)} px`);
        const barWidth = await chart
          .locator('.oc-bars__bar')
          .first()
          .evaluate((bar) => bar.getBoundingClientRect().width);
        if (barWidth > column) faults.push(`${at}: a bar of ${Math.round(barWidth)} px covers the next one`);
        if (shown.some(({ bottom }) => bottom > legendTop)) faults.push(`${at}: a label reaches the text below`);
        shown.forEach((label, index) => {
          const next = shown[index + 1];
          if (next && next.left - label.right < 0) faults.push(`${at}: ${label.text} touches ${next.text}`);
        });
        console.log(`${at}: ${shown.length} of ${labels.length} labels, columns of ${Math.round(column)} px`);
        if (options.out)
          await chart
            .locator('xpath=..')
            .screenshot({ path: join(options.out, `${person + 1}-${width}${picked ? '-picked' : ''}.png`) });
        if ((await page.locator('.oc-bars__col').nth(3).getAttribute('aria-pressed')) === 'true')
          await page.locator('.oc-bars__col').nth(3).click();
      }
    }
    await page.close();
  }
} finally {
  await lab.close();
}
console.log(`${judged} labels judged, ${faults.length} faults`);
for (const fault of faults) console.error(fault);
if (faults.length) process.exitCode = 1;
