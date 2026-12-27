/**
 * The days of the activity in the look Boxes at 360, 390, 768, 1024 and 1440 px, in Dark and Light, for a person with 3
 * active days and one with 120, in the last 12 months and in a chosen year. It fails when a day with its gap is smaller
 * than 10 px, when two names of months or weekdays touch, when a name is cut at the newest week, when the newest week is
 * not in view at the start, when the page scrolls sideways, and when the weeks scroll but the weekday names go with
 * them, no soft edge says that there is more, the first week cannot be reached or the keyboard cannot scroll them.
 *
 * pnpm exec tsx tools/lab/checks/activity-phone.mts <lab build> [--out <folder for pictures>] [--widths 360,1440]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { openActivityPerson } from '../activity-people';
import { ensureMirror, launchLab } from '../browser';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, widths: { type: 'string', default: '360,390,768,1024,1440' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

const LEAST_DAY = 10;
const SECTION = '._UserActivityFrame_frame';

const read = async (page: Page) => {
  const { names, ...drawn } = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.oc-heat-grid > i[data-level]')].map((cell) =>
      cell.getBoundingClientRect(),
    );
    const scroller = document.querySelector<HTMLElement>('.oc-heat-scroll');
    const view = (scroller ?? document.querySelector('#oc-heat'))?.getBoundingClientRect();
    return {
      pitch: (cells[1]?.top ?? 0) - (cells[0]?.top ?? 0),
      first: cells[0]?.left ?? 0,
      last: cells.at(-1)?.right ?? 0,
      view: { left: view?.left ?? 0, right: view?.right ?? 0 },
      scrolls: scroller ? scroller.scrollWidth > scroller.clientWidth : false,
      scrollLeft: scroller?.scrollLeft ?? 0,
      names: [...document.querySelectorAll('.oc-heat-month, .oc-heat-days > span')]
        .filter((node) => node.textContent)
        .map((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          const { left, right, top, bottom } = range.getBoundingClientRect();
          return { name: node.textContent, isMonth: node.matches('.oc-heat-month'), left, right, top, bottom };
        }),
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  return {
    ...drawn,
    months: names.filter(({ isMonth }) => isMonth),
    weekdays: names.filter(({ isMonth }) => !isMonth),
  };
};
type Drawn = Awaited<ReturnType<typeof read>>;

const faults: string[] = [];
let judged = 0;
function expect(isTrue: boolean, fault: string): void {
  judged++;
  if (!isTrue) faults.push(fault);
}

function judge(where: string, drawn: Drawn): void {
  const { pitch, last, view, months, weekdays, wide } = drawn;
  expect(pitch >= LEAST_DAY, `${where}: a day with its gap is ${pitch.toFixed(1)} px`);
  expect(months.length >= 11, `${where}: ${String(months.length)} names of months`);
  for (const [index, month] of months.entries()) {
    const next = months[index + 1];
    if (next) expect(month.right + 2 <= next.left, `${where}: ${month.name ?? ''} touches ${next.name ?? ''}`);
  }
  for (const [index, day] of weekdays.entries()) {
    const next = weekdays[index + 1];
    if (next) expect(day.bottom <= next.top + 1, `${where}: ${day.name ?? ''} lies on ${next.name ?? ''}`);
  }
  const end = months.at(-1);
  expect(Boolean(end && end.right <= view.right + 0.5), `${where}: ${end?.name ?? 'the last month'} is cut`);
  expect(last <= view.right + 0.5 && last >= view.left, `${where}: the newest week is out of view`);
  expect(wide <= 0, `${where}: the page is ${String(wide)} px too wide`);
}

async function judgeScroll(page: Page, where: string, before: Drawn): Promise<void> {
  const scroller = page.locator('.oc-heat-scroll');
  const fadesLeft = (): Promise<boolean> =>
    scroller.evaluate((node) => getComputedStyle(node).maskImage.endsWith('rgba(0, 0, 0, 0))'));
  expect(await fadesLeft(), `${where}: no soft edge says that there are earlier weeks`);
  await page.locator('.oc-activity-button').focus();
  let reached = false;
  for (let step = 0; step < 12 && !reached; step++) {
    await page.keyboard.press('Tab');
    reached = await scroller.evaluate((node) => node === document.activeElement);
  }
  expect(reached, `${where}: the Tab key does not reach the weeks`);
  if (!reached) return;
  expect(
    await scroller.evaluate((node) => {
      const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(node);
      return (outlineStyle !== 'none' && parseFloat(outlineWidth) > 0) || boxShadow !== 'none';
    }),
    `${where}: no focus ring on the weeks`,
  );
  if (out) await page.locator(SECTION).screenshot({ path: join(out, `${where.replaceAll(/[ ,]+/g, '-')}-focus.png`) });
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(500);
  const moved = await read(page);
  expect(moved.scrollLeft < before.scrollLeft, `${where}: the left arrow key does not scroll the weeks`);
  expect(moved.weekdays[0]?.left === before.weekdays[0]?.left, `${where}: the weekday names scroll with the weeks`);
  await scroller.evaluate((node) => {
    node.blur();
    node.scrollLeft = 0;
  });
  await page.waitForTimeout(200);
  const start = await read(page);
  expect(start.first >= start.view.left - 0.5, `${where}: the first week cannot be reached`);
  expect(!(await fadesLeft()), `${where}: the first week is faded`);
  expect(start.wide <= 0, `${where}: the page is too wide after a scroll`);
}

await ensureMirror();
const widths = options.widths.split(',').map(Number);
const HEIGHT = 1000;
// One browser for every width: each start would wait for a free place on a busy computer.
const lab = await launchLab({
  build,
  viewport: { width: widths[0] ?? 360, height: HEIGHT },
  scale: 2,
  keepProfile: false,
  userSettings: false,
});
try {
  for (const theme of ['overclock-dark', 'overclock-light'])
    for (const person of ['few', 'some'] as const) {
      const page = await openActivityPerson(lab.context, person, theme);
      for (const width of widths) {
        await page.setViewportSize({ width, height: HEIGHT });
        await page.reload();
        await page.locator(`${SECTION}:not([aria-busy]) .oc-heat-grid`).waitFor();
        await page.locator(SECTION).scrollIntoViewIfNeeded();
        const years = await page
          .locator('select[name="yearSelect"] option')
          .evaluateAll((all) => all.map((option) => (option as HTMLOptionElement).value));
        const lastFullYear = String(new Date().getFullYear() - 1);
        for (const year of ['', ...years.filter((one) => one === lastFullYear)]) {
          const where = `${theme}, ${person}, ${String(width)} px, ${year || 'last 12 months'}`;
          await page.locator('select[name="yearSelect"]').selectOption(year);
          await page.waitForTimeout(500);
          const drawn = await read(page);
          judge(where, drawn);
          if (out)
            await page.locator(SECTION).screenshot({ path: join(out, `${where.replaceAll(/[ ,]+/g, '-')}.png`) });
          if (drawn.scrolls) await judgeScroll(page, where, drawn);
        }
      }
      await page.close();
    }
} finally {
  await lab.close();
}
console.log(JSON.stringify({ ok: faults.length === 0, judged, faults }, null, 2));
if (faults.length) process.exitCode = 1;
