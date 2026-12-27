/**
 * The looks and the colours of the activity on a profile, with real clicks and keys, for three invented people (3, 120
 * and 340 active days) at 1440, 1319 and 360 px, in Dark and Light. It opens the panel beside the year list, picks every
 * look and every colour, and loads the page again. It fails when the panel moves the page or leaves the window, when a
 * look runs past its column or over the privacy choice, when it draws another number of active days than the data has,
 * when a pick is lost or shifts the page at the next load, when a colour does not reach the grid, the key and the
 * button, and when the year list shows another number of days or another bar than the data gives.
 *
 * pnpm exec tsx tools/lab/checks/activity-looks.mts <lab build> [--out <folder for pictures>] [--widths 1440,360]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import type { ActivityColorId, ActivityLookId } from '../../../src/settings/settings';
import { ACTIVITY_PEOPLE, activityOf, type ActivityPersonId, keyOf, openActivityPerson } from '../activity-people';
import { ensureMirror, launchLab } from '../browser';
import { faultsOfPaintedProbe, recordPaintedActivity } from '../painted-activity';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, widths: { type: 'string', default: '1440,1319,360' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const widths = options.widths.split(',').map(Number);

const ACTIVITY_LOOKS = [
  'boxes',
  'crosses',
  'knitted',
  'moons',
  'bits',
  'meadow',
  'segments',
  'abacus',
] as const satisfies readonly ActivityLookId[];
const ACTIVITY_COLORS = [
  'green',
  'teal',
  'blue',
  'violet',
  'pink',
  'red',
  'orange',
  'yellow',
  'grey',
  'theme',
  'rank',
] as const satisfies readonly ActivityColorId[];

const faults: string[] = [];
let judged = 0;
function expect(isTrue: boolean, fault: string): void {
  judged++;
  if (!isTrue) faults.push(fault);
}

const today = new Date();
const lastYear = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - 52 * 7);
/** The active days between two dates and their share of the days, up to today. */
function between(days: ReadonlyMap<string, number>, from: Date, to: Date): { active: number; share: number } {
  let active = 0;
  let all = 0;
  for (
    let day = from;
    day <= to && day <= today;
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  ) {
    all++;
    if (days.has(keyOf(day))) active++;
  }
  return { active, share: active / all };
}

/** Where the parts of the section are, and what is drawn. */
const read = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => {
      const node = [...document.querySelectorAll(selector)].find((one) => one.checkVisibility());
      const rect = node?.getBoundingClientRect();
      return rect
        ? { left: rect.left, top: rect.top + scrollY, right: rect.right, bottom: rect.bottom + scrollY }
        : null;
    };
    const heat = document.querySelector('#oc-heat');
    const cells = heat?.querySelectorAll('.oc-heat-grid > i[data-level]:not([data-level="0"])').length ?? 0;
    const drawn = heat?.querySelector('[data-active-drawn]')?.getAttribute('data-active-drawn');
    return {
      heat: box('#oc-heat'),
      drawing: box('#oc-heat > svg') ?? box('.oc-heat-body'),
      column: box('._UserActivityFrame_frame'),
      key: box('.oc-heat-scale'),
      privacy: box('._UserActivityFrame_selector:has(> #showPrivateActivity)'),
      button: box('.oc-activity-button'),
      years: box('select[name="yearSelect"]'),
      title: box('.oc-heat-head-title'),
      note: document.querySelector('.oc-heat-head-sub')?.textContent ?? '',
      name: heat?.getAttribute('aria-label') ?? '',
      active: drawn ? Number(drawn) : cells,
      height: document.documentElement.scrollHeight,
      window: document.documentElement.clientWidth,
    };
  });
type Look = Awaited<ReturnType<typeof read>>;

const overlap = (a: Look['key'], b: Look['key']): boolean =>
  Boolean(a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);

const panel = '#oc-activity-style';

async function openPanel(page: Page): Promise<void> {
  await page.locator('.oc-activity-button').click();
  await page.locator(panel).waitFor({ state: 'visible' });
  await page.waitForTimeout(250);
}

const isPanelInWindow = (page: Page): Promise<boolean> =>
  page.locator(panel).evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return (
      node.matches(':popover-open') &&
      rect.left >= 0 &&
      rect.top >= 0 &&
      rect.right <= document.documentElement.clientWidth &&
      rect.bottom <= innerHeight
    );
  });

function judgeSection(where: string, look: Look, active: number): void {
  expect(
    look.active === active,
    `${where}: ${String(look.active)} active days are drawn, the data has ${String(active)}`,
  );
  expect(look.note.startsWith(`${String(active)} active `), `${where}: the note says "${look.note}"`);
  expect(!overlap(look.key, look.privacy), `${where}: the key lies over the privacy choice`);
  expect(!overlap(look.drawing, look.privacy), `${where}: the drawing lies over the privacy choice`);
  expect(!overlap(look.drawing, look.key), `${where}: the drawing lies over the key`);
  const { drawing, column } = look;
  expect(
    [look.title, look.button, look.years, look.key, look.privacy].every(
      (part) => !part || (part.left >= 0 && part.right <= look.window),
    ),
    `${where}: a part of the section runs past the window`,
  );
  expect(
    Boolean(drawing && column && drawing.left >= column.left - 0.5 && drawing.right <= column.right + 0.5),
    `${where}: the drawing runs past its column`,
  );
}

async function judgePerson(context: BrowserContext, theme: string, person: ActivityPersonId): Promise<void> {
  const days = activityOf(person);
  const { active } = between(days, lastYear, today);
  const page = await openActivityPerson(context, person, theme);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(250);
    const at = `${person}, ${theme}, ${String(width)} px`;
    await page.locator('.oc-heat-head-title').scrollIntoViewIfNeeded();
    const before = await read(page);
    await openPanel(page);
    const after = await read(page);
    expect(JSON.stringify(before) === JSON.stringify(after), `${at}: opening the panel moves the page`);
    const { title, button, years } = before;
    expect(
      Boolean(title && button && years && Math.abs(title.top + title.bottom - years.top - years.bottom) < 12),
      `${at}: the title and the year list are not on one line`,
    );
    for (const id of ACTIVITY_LOOKS) {
      await page.locator(`${panel} [data-value="${id}"]`).click();
      await page.waitForTimeout(80);
      const look = await read(page);
      judgeSection(`${id}, ${at}`, look, active);
      expect(await isPanelInWindow(page), `${id}, ${at}: the panel is closed or runs past the window`);
      if (out) {
        await page.locator(panel).evaluate((node) => ((node as HTMLElement).style.visibility = 'hidden'));
        await page
          .locator('._UserActivityFrame_frame')
          .screenshot({ path: join(out, `${id}-${person}-${theme}-${String(width)}.png`) });
        await page.locator(panel).evaluate((node) => (node as HTMLElement).style.removeProperty('visibility'));
      }
    }
    await page.keyboard.press('Escape');
  }
  // Each person at another width, so a new load is judged at every width in both modes.
  await judgeReload(page, theme, person, widths[ACTIVITY_PEOPLE.indexOf(person) % widths.length] ?? 1440, active);
  await page.close();
}

/** The pick of the last look stays at the next visit, and that visit does not shift. */
async function judgeReload(
  page: Page,
  theme: string,
  person: ActivityPersonId,
  width: number,
  active: number,
): Promise<void> {
  const last = ACTIVITY_LOOKS.at(-1) ?? 'boxes';
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(recordPaintedActivity({ whileBusy: true }));
  await page.reload();
  await page.locator('#oc-heat').waitFor();
  await page.waitForTimeout(1200);
  const where = `${last} after a new load, ${person}, ${theme}, ${String(width)} px`;
  judgeSection(where, await read(page), active);
  const kept = await page.locator('.oc-activity-button').getAttribute('aria-label');
  const name = await page.locator('#oc-heat').getAttribute('aria-label');
  expect(
    Boolean(kept && name?.startsWith(kept.replace('Activity look: ', ''))),
    `${where}: the look is ${String(kept)}`,
  );
  const frames = await page.evaluate<string[]>('window.ocPainted');
  expect(frames.length === 1, `${where}: the section jumps: ${frames.join('; ')}`);
  await openPanel(page);
  const checked = await page.locator(`${panel} [role="radio"][aria-checked="true"]`).first().getAttribute('data-value');
  expect(checked === last, `${where}: the panel marks ${String(checked)}`);
  // Arrow keys move, Enter picks, Escape closes and gives the focus back.
  await page.keyboard.press('Home');
  await page.locator(`${panel} [data-value="${last}"]`).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const first = await page.locator(`${panel} [role="radio"][aria-checked="true"]`).first().getAttribute('data-value');
  expect(first === ACTIVITY_LOOKS[0], `${where}: ArrowRight and Enter pick ${String(first)}`);
  await page.keyboard.press('Escape');
  const focus = await page.evaluate(() => document.activeElement?.className ?? '');
  expect(focus.includes('oc-activity-button'), `${where}: Escape leaves the focus on "${focus}"`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPanel(page);
  await page.setViewportSize({ width: 360, height: 900 });
  await page.waitForTimeout(250);
  expect(await isPanelInWindow(page), `${where}: the open panel is past the window after a resize to 360 px`);
}

const coloursNow = (page: Page) =>
  page.evaluate(() => {
    const of = (selector: string): string => {
      const node = document.querySelector(selector);
      return node ? getComputedStyle(node).backgroundColor : '';
    };
    const mark = document.querySelector('.oc-activity-button-mark path.oc-activity-fill-4');
    return {
      grid: of('.oc-heat-grid > i[data-level="4"]'),
      key: of('.oc-heat-scale > i[data-level="4"]'),
      swatch: of('#oc-activity-style [aria-checked="true"] i[data-level="4"]'),
      mark: mark ? getComputedStyle(mark).fill : '',
      cell: document.querySelector('.oc-heat-grid') !== null,
    };
  });

async function judgeColours(context: BrowserContext, theme: string): Promise<void> {
  const page = await openActivityPerson(context, 'most', theme);
  await page.locator('.oc-heat-head-title').scrollIntoViewIfNeeded();
  await openPanel(page);
  await page.locator(`${panel} [data-value="boxes"]`).click();
  await page.evaluate(() => Object.assign(globalThis, { firstCell: document.querySelector('.oc-heat-grid > i') }));
  const seen = new Set<string>();
  for (const colour of ACTIVITY_COLORS) {
    await page.locator(`${panel} [data-value="${colour}"]`).click();
    await page.waitForTimeout(200);
    const now = await coloursNow(page);
    expect(
      Boolean(now.grid) && now.grid === now.key && now.grid === now.swatch && now.grid === now.mark,
      `${colour}, ${theme}: grid ${now.grid}, key ${now.key}, option ${now.swatch}, button ${now.mark}`,
    );
    seen.add(now.grid);
  }
  expect(
    seen.size === ACTIVITY_COLORS.length,
    `${theme}: ${String(ACTIVITY_COLORS.length - seen.size)} colours are equal`,
  );
  expect(
    await page.evaluate(
      () => (globalThis as unknown as { firstCell: Element }).firstCell === document.querySelector('.oc-heat-grid > i'),
    ),
    `${theme}: a colour draws the cells again`,
  );
  await page.keyboard.press('Escape');
  await page.close();
  const again = await openActivityPerson(context, 'most', theme);
  const kept = await again.locator('._UserActivityFrame_frame').getAttribute('data-oc-activity-colour');
  expect(kept === ACTIVITY_COLORS.at(-1), `${theme}: the colour after a new load is ${String(kept)}`);
  await openPanel(again);
  await again.locator(`${panel} [data-value="green"]`).click();
  await again.close();
}

async function judgeYears(context: BrowserContext, theme: string, person: ActivityPersonId): Promise<void> {
  const days = activityOf(person);
  const page = await openActivityPerson(context, person, theme);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    const select = page.locator('select[name="yearSelect"]');
    const at = `year list, ${person}, ${theme}, ${String(width)} px`;
    await select.scrollIntoViewIfNeeded();
    const closed = await select.boundingBox();
    await select.click();
    await page.waitForTimeout(350);
    const open = await select.boundingBox();
    expect(closed?.width === open?.width && closed?.height === open?.height, `${at}: the closed list changes its size`);
    if (out) await page.screenshot({ path: join(out, `years-${person}-${theme}-${String(width)}.png`) });
    const rows = await select.evaluate((node) =>
      [...(node as HTMLSelectElement).options].map((option) => {
        const bar = option.querySelector<HTMLElement>('.oc-activity-year-bar');
        const rect = bar?.getBoundingClientRect();
        const row = option.getBoundingClientRect();
        return {
          value: option.value,
          text: option.text,
          name: option.getAttribute('aria-label'),
          share: bar ? parseFloat(bar.style.getPropertyValue('--oc-activity-share')) / 100 : 0,
          start: rect?.left ?? null,
          width: rect?.width ?? 0,
          thick: rect?.height ?? 0,
          row: { left: row.left, right: row.right, height: row.height },
        };
      }),
    );
    const room = await page.evaluate(() => document.documentElement.clientWidth);
    const starts = new Set(rows.flatMap(({ start }) => (start === null ? [] : [Math.round(start)])));
    expect(starts.size <= 1, `${at}: the bars start at ${[...starts].join(', ')}`);
    expect(rows[0]?.text === 'Last 12 months', `${at}: the first entry is "${rows[0]?.text ?? ''}"`);
    for (const row of rows) {
      const year = Number(row.value);
      const { active, share } = year
        ? between(days, new Date(year, 0, 1), new Date(year, 11, 31))
        : between(days, lastYear, today);
      const text = `${row.text}, ${String(active)} ${active === 1 ? 'day' : 'days'}`;
      expect(row.name === text, `${at}: a row is named "${String(row.name)}", the data gives "${text}"`);
      expect(
        Math.abs(row.share - share) < 0.001,
        `${at}: the bar of ${row.text} shows ${String(row.share)}, not ${String(share)}`,
      );
      if (row.width)
        expect(row.width >= 90 && row.thick === 10, `${at}: a bar is ${String(row.width)}x${String(row.thick)} px`);
      expect(row.row.left >= 0 && row.row.right <= room, `${at}: the list runs past the window`);
      expect(row.row.height >= 44, `${at}: a row is ${String(row.row.height)} px high`);
    }
    // The keys of the native list: one year down, then Enter.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const value = await select.inputValue();
    const { active } = between(days, new Date(Number(value), 0, 1), new Date(Number(value), 11, 31));
    const look = await read(page);
    expect(value === String(today.getFullYear()), `${at}: ArrowDown and Enter pick "${value}"`);
    expect(look.note.startsWith(`${String(active)} active `), `${at}: the note says "${look.note}" for ${value}`);
    expect(
      look.active === active,
      `${at}: ${String(look.active)} days are drawn for ${value}, the data has ${String(active)}`,
    );
    await select.selectOption('');
    await page.locator('.oc-heat-head-title').click();
  }
  await page.close();
}

await ensureMirror();
await Promise.all(
  ['overclock-dark', 'overclock-light'].map(async (theme) => {
    const lab = await launchLab({
      build,
      viewport: { width: 1440, height: 900 },
      scale: 2,
      keepProfile: false,
      userSettings: false,
      pageScrollbars: true,
    });
    await lab.context.addInitScript('globalThis.__name = (f) => f');
    try {
      faults.push(...(await faultsOfPaintedProbe(lab.context)));
      await judgeColours(lab.context, theme);
      for (const person of ACTIVITY_PEOPLE) {
        await judgeYears(lab.context, theme, person);
        await judgePerson(lab.context, theme, person);
      }
    } catch (error) {
      faults.push(`${theme}: ${String(error).split('\n').slice(0, 3).join(' ')}`);
    } finally {
      await lab.close();
    }
  }),
);
for (const fault of faults) console.log(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
