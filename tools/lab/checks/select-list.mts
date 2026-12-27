/**
 * Checks the open list of every select (D224) with default settings in a fresh profile. In Dark and Light the list has
 * the ground and the font of our menus, stands next to its control inside the window, moves nothing on the page, and a
 * choice with the mouse or with the keys sets the value and sends one `change` event. Added selects cover what the
 * saved pages lack: groups, disabled and hidden options, long text, 120 options, the end of the window, a box that
 * clips, a dialog and list boxes. In Classic every select keeps the native appearance. Exits with an error when a rule
 * breaks.
 *
 * pnpm exec tsx tools/lab/checks/select-list.mts <lab build> [--pages a,b] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Locator, Page } from 'playwright';

import { launchLab, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

const PAGES =
  'profile,contest-status,submissions,gyms,contest-submit,problemset-submit,customtest,problem,ratings,user-contests';
const THEMES = ['overclock-dark', 'overclock-light'];
const WINDOW = { width: 1440, height: 900 };
const GAP = 4;
const LIST_MAX_WIDTH = 480;
const TOLERANCE_PX = 1;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, pages: { type: 'string', default: PAGES } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

const faults: string[] = [];
let opened = 0;
let chosen = 0;
let native = 0;

/** Site scripts must not act on a choice here: some of them load another page. */
const COUNT_CHANGES = `window.ocChanges = 0;
addEventListener('change', (event) => { window.ocChanges++; event.stopImmediatePropagation(); }, true);
addEventListener('submit', (event) => event.preventDefault(), true);`;

const row = (count: number): string =>
  Array.from({ length: count }, (_, index) => `<option>${String(index + 1)}. Problem of the list</option>`).join('');
const ADDED = `(() => {
  const place = document.createElement('div');
  place.id = 'added-selects';
  place.style.cssText = 'position: fixed; z-index: 9; left: 40px; top: 120px; width: 260px; height: 700px';
  place.innerHTML = \`
    <div style="height: 40px; overflow: hidden"><select id="added-groups" style="width: 200px">
      <option>Any language</option>
      <optgroup label="Compiled"><option>C++23</option><option disabled>Delphi 7</option><option hidden>Hidden</option></optgroup>
      <optgroup label="Interpreted"><option>PyPy 3</option><option>An option with a text that is much longer than the control, because a contest can have a long name and nobody may lose the end of it</option></optgroup>
    </select></div>
    <select id="added-long">${row(120)}</select>
    <select id="added-boxed" multiple><option>One</option><option>Two</option></select>
    <select id="added-sized" size="3"><option>One</option><option>Two</option></select>
    <select id="added-low" style="position: absolute; left: 0; bottom: 0">${row(9)}</select>\`;
  document.body.append(place);
  const dialog = document.createElement('dialog');
  dialog.innerHTML = '<select id="added-dialog"><option>First</option><option>Second</option></select>';
  document.querySelector('#body').append(dialog);
  document.querySelector('#body').append(place);
})()`;

interface Open {
  readonly isOpen: boolean;
  readonly appearance: string;
  readonly ground: readonly [seen: string, wanted: string];
  readonly font: readonly [seen: string, wanted: string];
  readonly list: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
  readonly control: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
  readonly window: { readonly width: number; readonly height: number };
  readonly page: string;
}

const LOOK = `(select) => {  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.cssText = 'background: var(--oc-menu-background); font: var(--oc-menu-font)';
  const wanted = getComputedStyle(probe);
  const menu = [wanted.backgroundColor, wanted.fontFamily + ' ' + wanted.fontSize];
  probe.remove();
  const list = getComputedStyle(select, '::picker(select)');
  const rows = [...select.options].map((option) => option.getBoundingClientRect()).filter((at) => at.height > 0);
  const at = (select.closest('.oc-filter-bar__control--inline') ?? select).getBoundingClientRect();
  const [width, height, pad] = [list.width, list.height, list.paddingTop].map(parseFloat);
  const left = Math.min(...rows.map((part) => part.left)) - pad;
  const middle = rows.filter((part) => part.top > at.top - height - 20 && part.bottom < at.bottom + height + 20);
  const isUnder = middle.some((part) => part.top >= at.bottom);
  const top = isUnder ? at.bottom + ${String(GAP)} : at.top - ${String(GAP)} - height;
  return {
    isOpen: select.matches(':open'), appearance: getComputedStyle(select).appearance,
    ground: [list.backgroundColor, menu[0]], font: [list.fontFamily + ' ' + list.fontSize, menu[1]],
    list: { left, top, right: left + width, bottom: top + height },
    control: { left: at.left, top: at.top, right: at.right, bottom: at.bottom },
    window: { width: innerWidth, height: innerHeight },
    page: [scrollX, scrollY, document.documentElement.scrollHeight, document.documentElement.scrollWidth].join(' '),
  };
}`;

/** As text, because tsx adds a helper to a named function that the page does not have. */
const readLook = (select: Locator): Promise<Open> =>
  select.evaluate((node, look) => (0, eval)(look)(node) as Open, `(${LOOK})`);

function faultsOf(before: Open, now: Open): string[] {
  const { list, control } = now;
  const found: string[] = [];
  if (!now.isOpen) found.push('did not open');
  if (now.appearance !== 'base-select') found.push(`has the appearance ${now.appearance}`);
  if (now.ground[0] !== now.ground[1]) found.push(`the ground of the list is ${now.ground.join(', not ')}`);
  if (now.font[0] !== now.font[1]) found.push(`the font of the list is ${now.font.join(', not ')}`);
  if (list.left < 0 || list.top < 0 || list.right > now.window.width || list.bottom > now.window.height)
    found.push(`the list leaves the window: ${JSON.stringify(list)}`);
  if (list.right - list.left < control.right - control.left - TOLERANCE_PX)
    found.push('the list is narrower than its control');
  if (list.right - list.left > Math.max(LIST_MAX_WIDTH, control.right - control.left) + TOLERANCE_PX)
    found.push(`the list is ${String(list.right - list.left)} px wide`);
  if (Math.min(Math.abs(list.left - control.left), Math.abs(list.right - control.right)) > TOLERANCE_PX)
    found.push(`the list has no edge of its control: ${JSON.stringify([list, control])}`);
  if (before.page !== now.page) found.push(`the page moved from ${before.page} to ${now.page}`);
  if (JSON.stringify(before.control) !== JSON.stringify(control)) found.push('the control moved');
  return found;
}

const settleList = (page: Page): Promise<void> => page.waitForTimeout(250);

async function judge(page: Page, select: Locator, where: string, picture?: string): Promise<void> {
  const fail = (text: string): void => void faults.push(`${where}: ${text}`);
  await select.scrollIntoViewIfNeeded();
  const before = await readLook(select);
  await select.click();
  await settleList(page);
  opened++;
  const now = await readLook(select);
  const found = faultsOf(before, now);
  found.forEach(fail);
  if (out && picture) await page.screenshot({ path: join(out, `${picture}.png`) });
  // A native list is not in the page, so nothing below can be done on it.
  if (!now.isOpen || now.appearance !== 'base-select') {
    await page.keyboard.press('Escape');
    return;
  }

  const state = (): Promise<{ index: number; changes: number }> =>
    select.evaluate((node: HTMLSelectElement) => ({
      index: node.selectedIndex,
      changes: (globalThis as unknown as { ocChanges: number }).ocChanges,
    }));
  const free = await select.evaluate((node: HTMLSelectElement) =>
    [...node.options].filter((option) => !option.disabled && option.checkVisibility()).map((option) => option.index),
  );
  const start = await state();
  const target = free.find((index) => index !== start.index);
  if (target === undefined) {
    await page.keyboard.press('Escape');
    return;
  }
  await select.locator('option').nth(target).click();
  await settleList(page);
  const byMouse = await state();
  if (byMouse.index !== target || byMouse.changes !== start.changes + 1)
    fail(`a click gave option ${String(byMouse.index)} and ${String(byMouse.changes - start.changes)} change events`);

  await select.focus();
  await page.keyboard.press('Space');
  await settleList(page);
  const at = free.indexOf(target);
  const isLast = at === free.length - 1;
  await page.keyboard.press(isLast ? 'ArrowUp' : 'ArrowDown');
  await page.keyboard.press('Enter');
  await settleList(page);
  const byKeys = await state();
  const wanted = free[isLast ? at - 1 : at + 1];
  if (byKeys.index !== wanted || byKeys.changes !== byMouse.changes + 1)
    fail(`the keys gave option ${String(byKeys.index)} and ${String(byKeys.changes - byMouse.changes)} change events`);
  if (await select.evaluate((node) => node.matches(':open'))) fail('stays open after a choice');
  // Back at the first choice: a control in a filter bar is as wide as its choice, on Codeforces' own list too.
  await select.evaluate((node: HTMLSelectElement, index) => {
    node.selectedIndex = index;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, start.index);
  await settleList(page);
  const after = await readLook(select);
  if (after.page !== before.page || JSON.stringify(after.control) !== JSON.stringify(before.control))
    fail('the page or the control is not as before once the list was used');
  chosen += 2;
}

const LISTS = 'select:not([multiple], [size], .SumoUnder)';

async function judgeAdded(page: Page, theme: string): Promise<void> {
  await page.evaluate(ADDED);
  for (const id of ['groups', 'long', 'low']) {
    await judge(page, page.locator(`#added-${id}`), `${theme} added ${id}`, `${theme}-added-${id}`);
  }
  const low = page.locator('#added-low');
  await low.click();
  await settleList(page);
  const { list, control } = await readLook(low);
  if (list.bottom > control.top) faults.push(`${theme} added low: the list does not turn up at the end of the window`);
  await page.keyboard.press('Escape');

  const long = page.locator('#added-long');
  await long.focus();
  await page.keyboard.press('Space');
  await settleList(page);
  await page.keyboard.type('57');
  await page.keyboard.press('Enter');
  await settleList(page);
  const found = await long.evaluate((node: HTMLSelectElement) => node.value);
  if (!found.startsWith('57.')) faults.push(`${theme} added long: typing 57 chose ${found}`);

  await long.evaluate((node) => {
    node.blur();
  });
  const at = await long.boundingBox();
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Input.synthesizeTapGesture', {
    x: (at?.x ?? 0) + 20,
    y: (at?.y ?? 0) + 10,
    gestureSourceType: 'touch',
  });
  await settleList(page);
  const touched = await readLook(long);
  if (!touched.isOpen || touched.appearance !== 'base-select') faults.push(`${theme} added long: a tap opens no list`);
  await page.keyboard.press('Escape');

  for (const id of ['boxed', 'sized']) {
    const appearance = await page.locator(`#added-${id}`).evaluate((node) => getComputedStyle(node).appearance);
    if (appearance === 'base-select') faults.push(`${theme} added ${id}: a list box has the appearance base-select`);
  }
  await page.evaluate(`document.querySelector('dialog:has(#added-dialog)').showModal()`);
  await judge(page, page.locator('#added-dialog'), `${theme} added dialog`, `${theme}-added-dialog`);
  await page.evaluate(`document.querySelector('dialog:has(#added-dialog)').close()`);
  await page.setViewportSize({ width: 360, height: 640 });
  await settleList(page);
  await judge(page, page.locator('#added-groups'), `${theme} added groups at 360 px`, `${theme}-added-narrow`);
}

const { vars } = readFixtureIndex();
const pages = selectLabPages(options.pages.split(','));
const lab = await launchLab({ build, viewport: WINDOW, scale: 1, keepProfile: false, userSettings: false });
try {
  for (const theme of [...THEMES, 'classic'])
    for (const { id, path } of pages) {
      const { page } = await openLabPage(lab.context, resolvePagePath({ id, path, label: id }, vars), theme);
      await page.evaluate(COUNT_CHANGES);
      let seen = 0;
      for (const select of await page.locator(LISTS).all()) {
        if (!(await select.isVisible()) || (await select.isDisabled())) continue;
        const name = `${theme} ${id} select ${String(seen)}`;
        if (theme === 'classic') {
          native++;
          const { appearance } = await readLook(select);
          if (appearance === 'base-select' || appearance === 'none') faults.push(`${name}: ${appearance}`);
        } else await judge(page, select, name, seen < 2 ? `${theme}-${id}-${String(seen)}` : undefined);
        seen++;
      }
      if (theme !== 'classic' && id === pages[0]?.id) await judgeAdded(page, theme);
      console.log(`${theme} ${id}: ${String(seen)} selects`);
      await page.close();
    }
} finally {
  await lab.close();
}

if (opened === 0) faults.push('no select was opened');
for (const fault of faults) console.log(`FAULT ${fault}`);
console.log(
  `${String(opened)} lists opened, ${String(chosen)} choices made, ${String(native)} native selects in Classic, ${String(faults.length)} faults`,
);
process.exitCode = faults.length > 0 ? 1 : 0;
