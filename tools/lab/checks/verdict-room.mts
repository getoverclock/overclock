/**
 * Checks that no table of submissions cuts a verdict (D270). It puts the longest verdicts of a contest and the button
 * "Show test 12" into the first rows of every such page and looks at 1440, 1280 and 1024 px: the words are whole, the
 * button is whole, and the last column is inside the frame. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/verdict-room.mts <lab build> [--shots <dir>]
 */
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { launchLab, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

const WIDTHS = [1440, 1280, 1024] as const;
const PAGES = ['contest-my', 'contest-status', 'submissions', 'problemset-status'];

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { shots: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

/** As text, because tsx adds a helper to a named function that the page does not have. */
const FILL = `(() => {
  const wrappers = [...document.querySelectorAll('.status-frame-datatable .submissionVerdictWrapper')].slice(0, 2);
  wrappers.forEach((wrapper, at) => {
    wrapper.innerHTML = '<span class="verdict-rejected">' + ['Wrong answer on pretest 12', 'Memory limit exceeded on pretest 12'][at] + '</span>';
    wrapper.parentElement.querySelector('.oc-show-test')?.remove();
    const button = document.createElement('button');
    button.className = 'oc oc-button oc-button--xs oc-show-test';
    button.textContent = 'Show test 12';
    wrapper.after(button);
  });
  return wrappers.length;
})()`;
const JUDGE = `(() => {
  const table = document.querySelector('.status-frame-datatable');
  const frame = table.closest('.datatable');
  const faults = [];
  for (const part of table.querySelectorAll('.submissionVerdictWrapper, .oc-show-test')) {
    const range = document.createRange();
    range.selectNodeContents(part);
    const text = range.getBoundingClientRect();
    for (let box = part; box !== frame; box = box.parentElement) {
      if (getComputedStyle(box).overflowX === 'visible' && box.localName !== 'td') continue;
      if (text.right > box.getBoundingClientRect().right + 1) { faults.push(part.textContent.trim() + ' is cut'); break; }
    }
    if ([part, ...part.querySelectorAll('*')].some((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline')) faults.push(part.textContent.trim() + ' ends in an ellipsis');
  }
  if (table.offsetWidth > frame.clientWidth + 1) faults.push('the table is ' + (table.offsetWidth - frame.clientWidth) + ' px wider than its frame');
  return [...new Set(faults)];
})()`;

const { vars } = readFixtureIndex();
const lab = await launchLab({
  extension: true,
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  // Without their room the page is 15 px wider, and a table that is too wide by that much fits.
  pageScrollbars: true,
});
let failed = 0;
try {
  for (const page of selectLabPages(PAGES)) {
    const { page: tab } = await openLabPage(lab.context, resolvePagePath(page, vars), 'overclock-dark', undefined, {
      wait: 'quiet',
    });
    if (!(await tab.evaluate(FILL))) throw new Error(`${page.id} has no row with a verdict`);
    for (const width of WIDTHS) {
      await tab.setViewportSize({ width, height: 900 });
      await tab.waitForTimeout(300);
      const faults = await tab.evaluate<string[]>(JUDGE);
      failed += faults.length;
      console.log(`${faults.length ? 'FAIL' : 'ok  '} ${page.id} ${String(width)} ${faults.join('; ')}`);
      if (options.shots) await tab.screenshot({ path: join(options.shots, `${page.id}.${String(width)}.png`) });
    }
    await tab.close();
  }
} finally {
  await lab.close();
}
if (failed) process.exitCode = 1;
