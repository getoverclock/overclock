/**
 * Checks the row Home logo of Customize Overclock (D205, D291) in Overclock Dark and Light at 1440 and 360 px. The panel
 * shows every mark in one grid without a click, no tile ends past the row, no mark leaves its tile or is drawn much
 * smaller than on the bar, nothing in the panel moves while the marks load or while a mark is tried, a saved mark that
 * left the grid has a tile of its own, and a tile shows one focus ring. The panel draws no picker of one top bar style.
 * Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/home-mark-row.mts <lab build> [folder for pictures]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { findHomeMark, marksInPicker } from '../../../src/themes/home-marks';
import { saveSettings } from '../bar-style';
import { ensureMirror, launchLab, openLabPage } from '../browser';

const THEMES = ['overclock-dark', 'overclock-light'];
const WIDTHS = [1440, 360];
/** The default, a mark that only a person who saved it sees, and the one with the most choices under the grid. */
const MARKS = ['default', 'wide', 'code-element'];
const HEIGHT = 900;
const PANEL = '.oc-settings-panel[open]';
const TILE = `${PANEL} .oc-home-mark-tile`;

const [build, out] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (out) mkdirSync(out, { recursive: true });

const fails: string[] = [];

/**
 * Every place the groups of the panel take, from the first frame that shows it. The last groups wait for the size of the
 * saved data. A string: tsx would wrap a function.
 */
const RECORD_ROWS = `(() => {
  const seen = (window.ocRowPlaces = new Set());
  const look = () => {
    const body = document.querySelector('${PANEL} .oc-settings-panel__body');
    if (body) {
      const top = body.getBoundingClientRect().top - body.scrollTop;
      seen.add([...body.querySelectorAll('.oc-settings__section')]
        .slice(0, 8).map((node) => Math.round(node.getBoundingClientRect().top - top)).join(' '));
    }
    requestAnimationFrame(look);
  };
  look();
})()`;

interface LineReading {
  readonly rowRight: number;
  readonly tiles: readonly {
    readonly name: string;
    readonly top: number;
    readonly left: number;
    readonly right: number;
  }[];
  readonly pastTile: readonly string[];
  readonly smallestZoom: number;
}

const readLine = (page: Page): Promise<LineReading> =>
  page.evaluate((tile) => {
    const tiles = [...document.querySelectorAll<HTMLElement>(tile)].filter((node) => node.checkVisibility());
    return {
      rowRight: Math.round(document.querySelector('.oc-home-mark-setting')?.getBoundingClientRect().right ?? 0),
      tiles: tiles.map((node) => {
        const box = node.getBoundingClientRect();
        return {
          name: node.dataset.homeMark ?? '',
          top: Math.round(box.top),
          left: Math.round(box.left),
          right: Math.round(box.right),
        };
      }),
      pastTile: tiles
        .filter((node) => {
          const bar = node.querySelector('.oc-home-mark-tile__bar')?.getBoundingClientRect();
          const mark = node.querySelector('.oc-home-mark')?.getBoundingClientRect();
          if (!bar || !mark || mark.width === 0) return true;
          // A part that is drawn past the box of its mark, as the board of Neon on light themes, counts too.
          const parts = [...node.querySelectorAll('.oc-home-mark__full svg, .oc-home-mark__full rect')]
            .filter((part) => !part.closest('mask, defs') && getComputedStyle(part).opacity !== '0')
            .map((part) => part.getBoundingClientRect());
          return [mark, ...parts].some(({ left, right }) => left < bar.left + 2 || right > bar.right - 2);
        })
        .map((node) => node.dataset.homeMark ?? ''),
      smallestZoom: Math.min(
        ...tiles.map((node) => {
          const mark = node.querySelector('.oc-home-mark');
          return mark ? Number(getComputedStyle(mark).zoom) : 0;
        }),
      ),
    };
  }, TILE);

/** How far the forms and the colours stand under the grid. */
const readChoicesPlace = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const [grid, choices] = ['.oc-home-mark-grid', '.oc-home-mark-choices'].map((part) =>
      [...document.querySelectorAll(part)].find((node) => node.checkVisibility()),
    );
    return Math.round((choices?.getBoundingClientRect().top ?? 0) - (grid?.getBoundingClientRect().top ?? 0));
  });

/** The boxes with an outline in the control that has the focus. */
const countRings = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const control = document.activeElement;
    return control
      ? [control, ...control.querySelectorAll('*')].filter((node) => getComputedStyle(node).outlineStyle !== 'none')
          .length
      : 0;
  });

async function checkRow(
  page: Page,
  where: string,
  homeMark: string,
  picture: (name: string) => Promise<void>,
): Promise<void> {
  const expect = (what: string, isRight: boolean, seen: unknown): void => {
    if (!isRight) fails.push(`${where}: ${what}: ${JSON.stringify(seen).slice(0, 400)}`);
  };
  await page.evaluate(RECORD_ROWS);
  await page.locator('.oc-tools > .oc-bar__icon-button').click();
  await page.locator(PANEL).waitFor();
  const isShown = await page
    .locator(`${TILE} .oc-home-mark`)
    .first()
    .waitFor({ state: 'attached', timeout: 4000 })
    .then(
      () => true,
      () => false,
    );
  expect('the panel shows marks without a click', isShown, 'no mark');
  expect('no picker of one top bar style', (await page.locator(`${PANEL} .oc-bar-card`).count()) !== 1, 'one card');
  if (!isShown) return;
  await page.waitForTimeout(500);
  const places = await page.evaluate<string[]>('[...window.ocRowPlaces]');
  expect('no section of the panel moves while the marks load', places.length === 1, places);

  await page.locator('.oc-home-mark-setting').evaluate((node) => {
    node.scrollIntoView({ block: 'center' });
  });
  const grid = await readLine(page);
  const wanted = marksInPicker(findHomeMark(homeMark), new Set()).length;
  const names = new Set(grid.tiles.map(({ name }) => name));
  expect('the grid shows every mark once', names.size === wanted && grid.tiles.length === wanted, [...names]);
  expect('the saved mark has a tile', names.has(findHomeMark(homeMark).id), [...names]);
  const lefts = new Set(grid.tiles.map(({ left }) => left));
  const lines = new Set(grid.tiles.map(({ top }) => top));
  expect('the tiles stand in full lines', lines.size === Math.ceil(wanted / lefts.size), [lefts.size, lines.size]);
  expect('a mark is drawn near its size on the bar', grid.smallestZoom >= 0.85, grid.smallestZoom);
  expect(
    'no tile ends past the row',
    grid.tiles.every(({ right }) => right <= grid.rowRight + 0.5),
    grid,
  );
  expect('no mark leaves its tile', grid.pastTile.length === 0, grid.pastTile);
  await page.locator(TILE).nth(1).hover();
  await page.waitForTimeout(400);
  await picture('hover');
  await page.mouse.move(1, 1);
  await page.locator('.oc-home-mark-setting').evaluate((node) => {
    node.scrollIntoView({ block: 'start' });
  });
  await picture('grid');

  await page.locator(`${TILE}[aria-checked="true"]`).focus();
  const choicesBefore = await readChoicesPlace(page);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  const choicesAfter = await readChoicesPlace(page);
  expect('nothing under the grid moves when a mark is tried', choicesBefore === choicesAfter, [
    choicesBefore,
    choicesAfter,
  ]);
  expect('a mark has one focus ring', (await countRings(page)) === 1, await countRings(page));
  await page.locator(`${PANEL} .oc-light[aria-pressed="true"]`).focus();
  await page.keyboard.press('ArrowRight');
  expect('a tab light has one focus ring', (await countRings(page)) === 1, await countRings(page));
  await picture('light-focus');
}

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: HEIGHT },
  scale: out ? 2 : 1,
  keepProfile: false,
  userSettings: false,
});
try {
  for (const theme of THEMES)
    for (const width of WIDTHS)
      for (const homeMark of MARKS) {
        await saveSettings(lab.context, { theme, topBar: { homeMark, homeMarkColor: 'plain', labels: 'text' } });
        const { page } = await openLabPage(lab.context, '/problemset', theme);
        await page.setViewportSize({ width, height: HEIGHT });
        await page.waitForTimeout(300);
        await checkRow(page, `${theme} ${String(width)} ${homeMark}`, homeMark, async (name) => {
          if (out) await page.screenshot({ path: join(out, `${name}-${theme}-${String(width)}-${homeMark}.png`) });
        });
        await page.close();
      }
} finally {
  await lab.close();
}
if (fails.length > 0) process.exitCode = 1;
console.log(JSON.stringify({ ok: fails.length === 0, build, fails }, null, 2));
