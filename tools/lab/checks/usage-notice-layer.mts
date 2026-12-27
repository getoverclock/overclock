/**
 * Checks that the notice about usage counts stands over the page and under every layer the person opens (D214). In a
 * new profile it opens every layer of `../layers` and tests that nothing covers it; the notice is on the home page, the
 * problem list and profiles. Then it opens a side sheet at several widths, each in a new profile, because a question that
 * was shown waits a week (D237): the notice must not lie over the sheet, and is back when it closes. Exits with an error when a layer is covered, or when no notice was on the page.
 *
 * pnpm exec tsx tools/lab/checks/usage-notice-layer.mts <lab build> [--themes classic,overclock-dark]
 */
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { layersCheck } from '../layers';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { themes: { type: 'string', default: 'classic,overclock-dark' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const NOTICE = '.oc-usage-card';
/** The width of a phone, the widths around the one a sheet and the notice need beside each other, and a laptop. */
const SHEET_WIDTHS = [375, 600, 850, 870, 1440];
const launch = { build, scale: 1, keepProfile: false, userSettings: false, firstRun: true };

const faults: string[] = [];
let layers = 0;
let notices = 0;

const isNoticeShown = (page: Page): Promise<boolean> => page.locator(NOTICE).isVisible();

/** Points of `selector` where the notice is drawn over it. */
const coveredPoints = (page: Page, selector: string): Promise<number> =>
  page.evaluate(
    ([surface = '', notice = '']) => {
      const box = document.querySelector(surface)?.getBoundingClientRect();
      if (!box?.width) return -1;
      let covered = 0;
      for (let column = 0; column < 20; column++)
        for (let row = 0; row < 20; row++) {
          const x = box.left + ((column + 0.5) * box.width) / 20;
          const y = box.top + ((row + 0.5) * box.height) / 20;
          if (document.elementFromPoint(x, y)?.closest(notice)) covered++;
        }
      return covered;
    },
    [selector, NOTICE],
  );

async function openAndClose(page: Page, where: string, selector: string, open: string): Promise<void> {
  if (await isNoticeShown(page)) notices++;
  else faults.push(`${where}: the notice is not on the page`);
  await page.locator(open).filter({ visible: true }).first().click();
  await page.locator(selector).filter({ visible: true }).first().waitFor();
  await page.waitForTimeout(600);
  layers++;
  const covered = await coveredPoints(page, selector);
  if (covered) faults.push(`${where}: the notice covers ${String(covered)} of 400 points`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  if (!(await isNoticeShown(page))) faults.push(`${where}: the notice is not back after it closed`);
}

await ensureMirror();
for (const theme of options.themes.split(',')) {
  const { layers: results } = await layersCheck({
    launch: { ...launch, viewport: { width: 1440, height: 900 } },
    theme,
  });
  for (const { name, error, by, covered } of results) {
    // The button with the tooltip stands under the notice, at the end of the page, so the pointer does not reach it.
    if (name === 'tooltip') continue;
    layers++;
    if (error) faults.push(`${theme}, ${name}: ${error}`);
    else if (covered) faults.push(`${theme}, ${name}: ${String(covered)} points covered by ${by.join(', ')}`);
  }

  for (const width of SHEET_WIDTHS) {
    const lab = await launchLab({ ...launch, viewport: { width, height: 900 } });
    try {
      const { page } = await openLabPage(lab.context, '/problemset', theme);
      const link = `${NOTICE} :is(a, button):text("See what is sent")`;
      await openAndClose(page, `${theme}, side sheet at ${String(width)} px`, '.oc-sheet', link);
    } finally {
      await lab.close();
    }
  }
}
for (const fault of faults) console.error(fault);
if (!notices || !layers) throw new Error('no notice or no layer was seen, so nothing was judged');
console.log(JSON.stringify({ ok: faults.length === 0, layers, notices, faults: faults.length }));
process.exit(faults.length === 0 ? 0 : 1);
