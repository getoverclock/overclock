/**
 * Checks a look change on an open page (D214): the page then has the colors of a page that is loaded with the new look.
 * It counts the texts that the contrast guard recolored and compares the text and ground color of the table cells and
 * links with a new tab. A look is picked in the palette on three pages, and on the problem list it also comes from the
 * palette preview (arrow key), from another tab, from "Match system" and from the lab's own theme pin over a saved
 * Classic. Exits with an error when a color differs, and when no cell was compared.
 *
 * pnpm exec tsx tools/lab/checks/look-change.mts <lab build> [--ways palette,preview,tab,system,pin]
 */
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, launchLab } from '../browser';
import { openSavedLook, saveLook } from './saved-look.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { ways: { type: 'string', default: 'palette,preview,tab,system,pin' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

const PAGES = ['/problemset', '/problemset/status', '/contest/2294'];
const NAMES: Readonly<Record<string, string>> = {
  'overclock-dark': 'Overclock Dark',
  'overclock-light': 'Overclock Light',
  'tokyo-night': 'Tokyo Night',
};
/** Longer than every color transition of the kit and than the idle time the guard waits for. */
const AFTER_CHANGE_MS = 1500;

type Way = 'palette' | 'preview' | 'tab' | 'system' | 'pin';
interface Change {
  readonly way: Way;
  readonly from: string;
  readonly to: string;
  readonly path: string;
}

const CHANGES: readonly Change[] = [
  ...PAGES.flatMap((path) =>
    [
      ['classic', 'overclock-dark'],
      ['overclock-light', 'overclock-dark'],
      ['overclock-dark', 'overclock-light'],
      ['overclock-dark', 'tokyo-night'],
    ].map(([from = '', to = '']) => ({ way: 'palette' as const, from, to, path })),
  ),
  { way: 'preview', from: 'overclock-light', to: 'overclock-dark', path: '/problemset' },
  { way: 'tab', from: 'overclock-light', to: 'overclock-dark', path: '/problemset' },
  { way: 'tab', from: 'classic', to: 'overclock-light', path: '/problemset' },
  { way: 'system', from: 'overclock-light', to: 'overclock-dark', path: '/problemset' },
  { way: 'pin', from: 'classic', to: 'overclock-dark', path: '/problemset' },
  { way: 'pin', from: 'classic', to: 'overclock-dark', path: '/problemset/status' },
];

async function open(context: BrowserContext, path: string, system: 'light' | 'dark'): Promise<Page> {
  const page = await openSavedLook(context, path, (blank) => blank.emulateMedia({ colorScheme: system }));
  await page.waitForTimeout(AFTER_CHANGE_MS);
  return page;
}

interface Colors {
  readonly theme: string;
  readonly recolored: number;
  readonly cells: Readonly<Record<string, string>>;
}

const readColors = (page: Page): Promise<Colors> =>
  page.evaluate(() => ({
    theme: document.documentElement.dataset.ocTheme ?? 'classic',
    recolored: document.querySelectorAll('[data-oc-orig-color]').length,
    // By place, not by order: Overclock adds marks and the "Result" column when their data comes, on a later visit.
    cells: Object.fromEntries(
      [...document.querySelectorAll<HTMLTableRowElement>('#pageContent .datatable tr')].flatMap((row, line) =>
        [...row.cells].flatMap((cell) =>
          [cell, ...cell.querySelectorAll('a')].map((element) => {
            const { color, backgroundColor } = getComputedStyle(element);
            const ofCodeforces = [...row.cells].filter((other) => !other.dataset.ocProblemCol);
            const column = cell.dataset.ocProblemCol ?? String(ofCodeforces.indexOf(cell));
            const place = `row ${String(line)}, column ${column} ${element.getAttribute('href') ?? ''}`;
            return [place, `${color} on ${backgroundColor}`];
          }),
        ),
      ),
    ) as Record<string, string>,
  }));

async function findInPalette(page: Page, text: string, row: string): Promise<void> {
  await page.keyboard.press('Control+k');
  await page.locator('.oc-palette input').first().fill(text);
  await page.locator('.oc-palette__item', { hasText: row }).first().waitFor();
}

async function pickInPalette(page: Page, theme: string): Promise<void> {
  const name = NAMES[theme] ?? theme;
  await findInPalette(page, name, name);
  // The first Enter shows the theme, the second one keeps it.
  await page.keyboard.press('Enter');
  await page.waitForFunction((id) => document.documentElement.dataset.ocTheme === id, theme);
  await page.keyboard.press('Enter');
  await page.locator('dialog.oc-palette[open]').waitFor({ state: 'detached' });
}

/** Both Overclock themes are in this list, the light one first. */
async function previewWithArrows(page: Page): Promise<void> {
  await findInPalette(page, 'theme overclock', 'Overclock Dark');
  await page.keyboard.press('ArrowDown');
}

async function judge({ way, from, to, path }: Change): Promise<{ faults: string[]; cells: number; recolored: number }> {
  const lab = await launchLab({
    build: build ?? '',
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  try {
    const auto = { theme: 'auto', lightTheme: 'overclock-light', darkTheme: 'overclock-dark' };
    await saveLook(lab.context, way === 'system' ? auto : { theme: from });
    const page = await open(lab.context, way === 'pin' ? `${path}?oc-theme=${to}` : path, 'light');
    if (way === 'palette') await pickInPalette(page, to);
    else if (way === 'preview') await previewWithArrows(page);
    else if (way === 'tab') await saveLook(lab.context, { theme: to });
    else if (way === 'system') await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction((id) => document.documentElement.dataset.ocTheme === id, to);
    await page.waitForTimeout(AFTER_CHANGE_MS);
    const changed = await readColors(page);
    if (way !== 'system') await saveLook(lab.context, { theme: to });
    const fresh = await readColors(await open(lab.context, path, 'dark'));

    const faults: string[] = [];
    if (changed.theme !== to || fresh.theme !== to) faults.push(`theme ${changed.theme}, in a new tab ${fresh.theme}`);
    if (changed.recolored !== fresh.recolored)
      faults.push(`${String(changed.recolored)} recolored texts, in a new tab ${String(fresh.recolored)}`);
    const places = Object.keys(changed.cells);
    const both = places.filter((place) => fresh.cells[place] !== undefined);
    if (both.length < places.length * 0.9)
      faults.push(`only ${String(both.length)} of ${String(places.length)} cells and links are in the new tab`);
    const wrong = both.filter((place) => changed.cells[place] !== fresh.cells[place]);
    const [first = ''] = wrong;
    if (wrong.length)
      faults.push(
        `${String(wrong.length)} cells and links differ, ${first} is ${changed.cells[first] ?? ''} and not ${fresh.cells[first] ?? ''}`,
      );
    return {
      faults: faults.map((fault) => `${way} ${from} to ${to} on ${path}: ${fault}`),
      cells: both.length,
      recolored: changed.recolored,
    };
  } finally {
    await lab.close();
  }
}

await ensureMirror();
const ways = options.ways.split(',');
const queue = CHANGES.filter(({ way }) => ways.includes(way));
const changes = queue.length;
const found: string[] = [];
let cells = 0;
let recolored = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let change = queue.shift(); change; change = queue.shift()) {
      const result = await judge(change);
      found.push(...result.faults);
      cells += result.cells;
      recolored += result.recolored;
    }
  }),
);
for (const fault of found) console.error(fault);
if (!cells) throw new Error('no table cell was seen, so nothing was judged');
console.log(JSON.stringify({ ok: found.length === 0, changes, cells, recolored, faults: found.length }));
process.exit(found.length === 0 ? 0 : 1);
