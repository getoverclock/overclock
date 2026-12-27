/**
 * Checks the organization list of the Ratings page (D226) in Dark and Light on three widths, with real clicks and keys:
 * each section shows its largest groups first, "Show all" adds rows without moving the counts, every filter opens its
 * own section, a search finds a group by its name and shows that it runs over all organizations, a group opens its
 * members under its own name, no school shows a place, and Tab, the arrows and Escape reach and leave every part. Exits
 * with an error when a rule breaks.
 *
 * It needs `pnpm lab derive-friends` and `pnpm lab derive-ratings` once.
 *
 * pnpm exec tsx tools/lab/checks/organization-picker.mts <lab build> [--widths <px,px>] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { launchLab, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

const THEMES = ['overclock-dark', 'overclock-light'];
const CONTROL = '[data-oc-loc=oc-loc-organization]';
const FILTERS = ['All', 'Universities', 'Companies', 'Schools'];
const HEADINGS: Readonly<Record<string, string>> = {
  Universities: 'Universities',
  Companies: 'Companies',
  Schools: 'Schools and olympiads',
};

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { widths: { type: 'string' }, out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const widths = (options.widths ?? '1440,1024,360').split(',').map(Number);

const { vars } = readFixtureIndex();
const [spec] = selectLabPages(['ratings-any-time']);
if (!spec) throw new Error('No lab page ratings-any-time');
const path = resolvePagePath(spec, vars);
const faults: string[] = [];
let judged = 0;

/** What a person sees in the panel: the rows inside the list, top to bottom. */
const look = (page: Page) =>
  page.evaluate((control) => {
    const panel = document.querySelector<HTMLElement>(`${control} .oc-loc-panel`);
    const list = panel?.querySelector<HTMLElement>('.oc-loc-list');
    const box = panel?.getBoundingClientRect();
    const rows = [...(list?.querySelectorAll<HTMLElement>('.oc-loc-row') ?? [])]
      .map((row) => ({
        top: row.offsetTop,
        isHeading: row.classList.contains('oc-loc-row--heading'),
        isGroup: row.hasAttribute('data-oc-loc-group') && row.dataset.ocLocGroup !== 'smaller',
        depth: Number(row.style.getPropertyValue('--oc-loc-depth')),
        name: row.querySelector('.oc-loc-name')?.textContent ?? row.firstElementChild?.textContent ?? row.textContent,
        nameLeft: row.querySelector('.oc-loc-name')?.getBoundingClientRect().left ?? 0,
        isCut: [...row.querySelectorAll<HTMLElement>('.oc-loc-name')].some(
          (name) => name.scrollWidth > name.clientWidth,
        ),
        action: row.querySelector('.oc-loc-show-all')?.textContent ?? null,
        hasPlace: row.querySelector('.oc-loc-place') !== null,
        countRight: row.querySelector('.oc-loc-count')?.getBoundingClientRect().right ?? null,
      }))
      .sort((a, b) => a.top - b.top);
    const filters = [...(panel?.querySelectorAll<HTMLElement>('.oc-loc-filters > button') ?? [])];
    return {
      isOpen: panel?.hidden === false,
      rows,
      height: list?.querySelector<HTMLElement>('.oc-loc-spacer')?.offsetHeight ?? 0,
      filters: filters.map((button) => button.textContent),
      pressed: filters.find((button) => button.getAttribute('aria-pressed') === 'true')?.textContent ?? null,
      cutFilters: filters
        .filter((button) => button.scrollWidth > button.clientWidth)
        .map((button) => button.textContent),
      isInside: box ? box.left >= 0 && box.right <= innerWidth : false,
      pageWidth: document.documentElement.scrollWidth,
      focus: document.activeElement?.textContent || document.activeElement?.className || '',
      isSearchFocused: document.activeElement?.classList.contains('oc-loc-search') === true,
    };
  }, CONTROL);

for (const width of widths) {
  const lab = await launchLab({
    build,
    viewport: { width, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    for (const theme of THEMES) {
      const fault = (text: string): void => {
        faults.push(`${theme} ${String(width)}: ${text}`);
      };
      const { page } = await openLabPage(lab.context, path, theme);
      const picture = async (name: string): Promise<void> => {
        if (!out) return;
        await page.waitForTimeout(250);
        await page.screenshot({ path: join(out, `${name}-${theme.replace('overclock-', '')}-${String(width)}.png`) });
      };
      const search = page.locator(`${CONTROL} .oc-loc-search`);
      const filter = (label: string) => page.locator(`${CONTROL} .oc-loc-filters > button`, { hasText: label });
      judged++;

      const { pageWidth } = await look(page);
      await page.locator(`${CONTROL} > button`).click();
      await page.waitForSelector(`${CONTROL} [data-oc-loc-group]`);
      const first = await look(page);
      if (first.filters.join() !== FILTERS.join()) fault(`the filters are ${first.filters.join(', ')}`);
      if (first.cutFilters.length > 0) fault(`the filters ${first.cutFilters.join(', ')} are cut`);
      if (first.pressed !== 'All') fault(`"${String(first.pressed)}" is on when the list opens`);
      if (!first.isInside || first.pageWidth > pageWidth) fault('the list reaches past the window');
      if (!first.isSearchFocused) fault('the search field has no focus when the list opens');
      await picture('all');

      for (const label of FILTERS.slice(1)) {
        const heading = HEADINGS[label] ?? '';
        await filter('All').click();
        await page.locator(`${CONTROL} .oc-loc-list`).evaluate((list) => (list.scrollTop = 0));
        const row = page.locator(`${CONTROL} .oc-loc-row--heading`, { hasText: heading });
        const closed = await look(page);
        const count = Number(/\d+/u.exec((await row.locator('.oc-loc-show-all').textContent()) ?? '')?.[0]);
        await row.locator('.oc-loc-show-all').click();
        const open = await look(page);
        if (open.height <= closed.height) fault(`"Show all" of ${heading} adds no row`);
        const rights = [...closed.rows, ...open.rows].flatMap(({ countRight }) => countRight ?? []);
        if (new Set(rights).size > 1) fault(`the counts move when ${heading} opens`);
        if ((await row.locator('.oc-loc-show-all').textContent()) !== 'Show fewer')
          fault(`${heading} cannot close again`);
        await row.locator('.oc-loc-show-all').click();
        if ((await look(page)).height !== closed.height) fault(`"Show fewer" of ${heading} leaves rows`);

        await filter(label).click();
        const section = await look(page);
        if (section.pressed !== label) fault(`the filter ${label} is not on after a click`);
        const headings = section.rows.filter(({ isHeading }) => isHeading).map(({ name }) => name);
        if (headings.join() !== heading) fault(`the filter ${label} shows ${headings.join(', ')}`);
        const groupHeight = 44;
        const groups = Math.round(
          (section.height - (section.rows.find(({ isGroup }) => isGroup)?.top ?? 0)) / groupHeight,
        );
        if (groups !== count) fault(`${heading} says ${String(count)} groups and shows ${String(groups)}`);
        if (section.rows.some(({ isGroup, isCut }) => isGroup && isCut)) fault(`a group name is cut under ${heading}`);
        if (!section.isSearchFocused) fault(`the search field loses the focus to the filter ${label}`);
        await picture(label.toLowerCase());

        const group = section.rows.find(({ isGroup }) => isGroup);
        await page.locator(`${CONTROL} [data-oc-loc-group]`).first().click();
        const members = (await look(page)).rows.filter(({ depth }) => depth === 1);
        if (members.length === 0) fault(`${String(group?.name)} opens no member`);
        if (new Set(members.map(({ nameLeft }) => nameLeft)).size > 1)
          fault(`the members of ${heading} do not line up`);
        if (members.some(({ nameLeft }) => nameLeft < (group?.nameLeft ?? 0)))
          fault(`a member under ${heading} starts left of its group`);
        if (label !== 'Universities' && members.some(({ hasPlace }) => hasPlace))
          fault(`a member under ${heading} shows a place`);
        await picture(`${label.toLowerCase()}-open`);
        await page.locator(`${CONTROL} [data-oc-loc-group]`).first().click();
      }

      await search.fill('big te');
      const found = await look(page);
      if (found.pressed !== 'All') fault('a search runs over all organizations, but another filter is on');
      if (found.rows[0]?.name !== 'Big Tech') fault(`"big te" finds ${String(found.rows[0]?.name)} first`);
      await search.fill('google');
      const google = (await look(page)).rows.filter(({ name }) => name === 'Google');
      if (google.length !== 1) fault(`"google" finds ${String(google.length)} rows named Google`);
      await picture('search');
      await search.fill('');

      await search.press('Tab');
      const onFilter = await look(page);
      if (!onFilter.isOpen || onFilter.focus !== 'All') fault('Tab does not go from the search field to the filters');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      if ((await look(page)).pressed !== 'Universities') fault('Enter does not press a filter');
      await page.keyboard.press('ArrowDown');
      if (!(await look(page)).isSearchFocused) fault('the down arrow does not go back to the search field');
      await filter('All').click();
      const before = (await look(page)).height;
      // Any organization, the own one of the lab user when the page knows it, then the heading of the first section.
      const heading = page.locator(`${CONTROL} .oc-loc-row--heading[data-oc-active]`);
      for (let press = 0; press < 3 && (await heading.count()) === 0; press++) await search.press('ArrowDown');
      await search.press('Enter');
      if ((await look(page)).height <= before) fault('the keyboard cannot open a whole section');
      await search.press('Escape');
      if ((await look(page)).isOpen) fault('Escape does not close the list');
      await page.close();
    }
  } finally {
    await lab.close();
  }
}

console.log(JSON.stringify({ ok: faults.length === 0 && judged > 0, judged, faults }, null, 2));
process.exit(faults.length === 0 && judged > 0 ? 0 : 1);
