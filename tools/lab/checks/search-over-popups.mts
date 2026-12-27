/**
 * Checks that the search opens over every popup of Codeforces, lies over it, takes the keys, and that one Esc closes
 * the search alone: the popup stays, with the text typed into it, and the next Esc closes the popup. The same holds for
 * our other layers over "Ask a question". Then it opens the search on a problem in full screen. Exits with an error when a part fails.
 *
 * pnpm exec tsx tools/lab/checks/search-over-popups.mts <lab build> [--theme overclock-dark]
 */
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { openState } from '../unseen/open-state.mts';
import { STATES } from '../unseen/states.mts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { theme: { type: 'string', default: 'overclock-dark' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const QUESTION = 'Is n at most 10^5?';
/** Longer than the fade of a popup, which still counts as shown while it goes. */
const GONE_MS = 1200;
const SEARCH = 'dialog.oc-palette[open]';
const POPUP = '#facebox .popup, #facebox .content, #cboxContent';

/** Our other layers: how a person opens each one while a popup is open. The list of shortcuts is a page of the search. */
const LAYERS: readonly { readonly name: string; readonly typed: string | null; readonly layer: string }[] = [
  { name: 'My practice', typed: '>my practice', layer: '.oc-practice' },
  { name: 'Customize', typed: '>customize', layer: '.oc-settings-panel' },
  { name: 'the shortcut list', typed: '?', layer: SEARCH },
  { name: 'the problem preview', typed: null, layer: '.oc-peek-sheet' },
];

const faults: string[] = [];
let popups = 0;

interface Shown {
  readonly search: boolean;
  readonly popup: boolean;
  readonly text: string | undefined;
  readonly covered: number;
  readonly hasFocus: boolean;
}

const readShown = (page: Page): Promise<Shown> =>
  page.evaluate(
    ([searchSelector = '', popupSelector = '']) => {
      const search = document.querySelector(searchSelector);
      const box = search?.getBoundingClientRect();
      let covered = 0;
      for (let step = 0; search && box && step < 256; step++) {
        const x = box.left + (((step % 16) + 0.5) * box.width) / 16;
        const y = box.top + ((Math.floor(step / 16) + 0.5) * box.height) / 16;
        const hit = document.elementFromPoint(x, y);
        if (hit && !search.contains(hit)) covered++;
      }
      return {
        search: search !== null,
        popup: [...document.querySelectorAll(popupSelector)].some((part) =>
          part.checkVisibility({ opacityProperty: true }),
        ),
        text: document.querySelector<HTMLTextAreaElement>('#facebox textarea')?.value,
        covered,
        hasFocus: search?.contains(document.activeElement) ?? false,
      };
    },
    [SEARCH, POPUP],
  );

async function openSearch(page: Page, where: string): Promise<boolean> {
  await page.keyboard.press('Control+k');
  const opened = await page
    .locator(SEARCH)
    .waitFor({ timeout: 5000 })
    .then(
      () => true,
      () => false,
    );
  await page.waitForTimeout(500);
  const { covered, hasFocus } = await readShown(page);
  if (!opened) faults.push(`${where}: the search did not open`);
  else if (covered || !hasFocus)
    faults.push(`${where}: ${String(covered)} of 256 points covered, focus in the search: ${String(hasFocus)}`);
  return opened;
}

await ensureMirror();
const lab = await launchLab({ build, scale: 1, keepProfile: false, viewport: { width: 1440, height: 900 } });
try {
  for (const state of STATES) {
    const { page } = await openState(lab.context, state, values.theme, 1440);
    const before = await readShown(page);
    if (before.text !== undefined) await page.locator('#facebox textarea').first().fill(QUESTION);
    if (await openSearch(page, state.id)) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(GONE_MS);
      const once = await readShown(page);
      if (once.search) faults.push(`${state.id}: Esc does not close the search`);
      if (before.popup) {
        popups++;
        if (!once.popup) faults.push(`${state.id}: one Esc closes the search and the popup under it`);
        if (before.text !== undefined && once.text !== QUESTION) faults.push(`${state.id}: the typed text is lost`);
        // The calendar of Codeforces takes one Esc for itself, also without the search.
        const isInCalendar = await page.evaluate(() => document.activeElement?.matches('.hasDatepick') ?? false);
        for (let press = 0; press < (isInCalendar ? 2 : 1); press++) {
          await page.keyboard.press('Escape');
          await page.waitForTimeout(GONE_MS);
        }
        if ((await readShown(page)).popup) faults.push(`${state.id}: the next Esc does not close the popup`);
      }
    }
    await page.close();
  }
  const question = STATES.find(({ id }) => id === 'ask-question');
  if (!question) throw new Error('the state "ask-question" is gone');
  for (const { name, typed, layer } of LAYERS) {
    const { page } = await openState(lab.context, question, values.theme, 1440);
    await page.locator('#facebox textarea').first().fill(QUESTION);
    if (typed === null) {
      await page.locator('.oc-peek-btn').first().focus();
      await page.keyboard.press('Enter');
    } else {
      await openSearch(page, name);
      await page.keyboard.type(typed, { delay: 30 });
      await page.waitForTimeout(500);
      if (layer !== SEARCH) await page.keyboard.press('Enter');
    }
    const shown = page.locator(layer).filter({ visible: true }).first();
    await shown.waitFor({ timeout: 8000 });
    await page.waitForTimeout(500);
    // One Esc may only go a step back inside a layer.
    for (let press = 0; press < 2 && (await shown.isVisible()); press++) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(GONE_MS);
    }
    const { popup, text } = await readShown(page);
    if (await shown.isVisible()) faults.push(`${name} over a popup: Esc does not close it`);
    if (!popup || text !== QUESTION) faults.push(`${name} over a popup: Esc closes the popup under it`);
    await page.close();
  }
  for (const layout of ['desk', 'column']) {
    const { page } = await openLabPage(lab.context, `/problemset/problem/4/A#oc-layout=${layout}`, values.theme);
    await page.waitForTimeout(1000);
    await page.keyboard.press('f');
    await page.waitForFunction(() => window.innerHeight !== 900, undefined, { timeout: 5000 }).catch(() => undefined);
    await openSearch(page, `${layout}, full screen`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    if ((await readShown(page)).search) faults.push(`${layout}, full screen: Esc does not close the search`);
    await page.keyboard.press('f');
    await page.waitForTimeout(500);
    await page.close();
  }
} finally {
  await lab.close();
}
for (const fault of faults) console.error(fault);
if (popups < 5) throw new Error(`only ${String(popups)} popups were judged`);
console.log(JSON.stringify({ ok: faults.length === 0, states: STATES.length, popups, faults: faults.length }));
process.exit(faults.length === 0 ? 0 : 1);
