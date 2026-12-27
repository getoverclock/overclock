/**
 * Checks the fill of solved and tried rows (D250) on the problemset and a contest's problems, in every built-in theme:
 * each row is filled edge to edge in the shade of its state at 1440 and 390 px, a row under the pointer gets another
 * shade, a line stays between two filled rows, every text of a filled row reaches 4.5:1, and an icon and the tile 3:1. All
 * of it holds on a normal screen and on a Display P3 one, where the fills are richer (D256). In Classic no row has the
 * fill. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/problem-rows.mts <lab build> [--themes a,b] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { labOrigin } from '../paths';

const PAGES = { problemset: '/problemset', contest: '/contest/2294' } as const;
/** The state of each problem row from the first on: two filled neighbours of each pair, and rows without a state. */
const STATES = ['accepted', 'accepted', 'rejected', 'rejected', 'accepted', '', ''] as const;
const TEXT_FLOOR = 4.5;
const TILE_FLOOR = 3;
const GAMUTS = ['srgb', 'p3'] as const;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, themes: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const themes = options.themes?.split(',') ?? PALETTE_THEMES.map((theme) => theme.id);

/** The page as the mirror sends it, with {@link STATES} on its first problems. */
function withStates(html: string): string {
  let row = 0;
  return html.replace(/<tr(?:\s+class="[^"]*")?(?=[^>]*>\s*<td class="id)/g, (tag) => {
    const state = STATES[row];
    row += 1;
    return state === undefined ? tag : `<tr${state && ` class="${state}-problem"`}`;
  });
}

const faults: string[] = [];
let judgedTexts = 0;

/** What a person sees of the rows with a state. Colors are read from a Display P3 canvas, which knows every CSS color. */
const readRows = (page: Page) =>
  page.evaluate(
    ([textFloor, tileFloor]) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const pen = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'display-p3' })!;
      /** The last color is drawn with `opacity`. */
      const painted = (colors: readonly string[], opacity = 1): number[] => {
        pen.clearRect(0, 0, 1, 1);
        for (const [index, color] of colors.entries()) {
          pen.globalAlpha = index === colors.length - 1 ? opacity : 1;
          pen.fillStyle = color;
          pen.fillRect(0, 0, 1, 1);
        }
        return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const behind = (element: Element): string[] => {
        const colors: string[] = [];
        for (let at: Element | null = element; at; at = at.parentElement)
          colors.unshift(getComputedStyle(at).backgroundColor);
        return ['white', ...colors];
      };
      const opacityOf = (element: Element | null): number =>
        element ? Number(getComputedStyle(element).opacity) * opacityOf(element.parentElement) : 1;
      const light = (rgb: readonly number[]): number =>
        rgb
          .map((part) => part / 255)
          .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
          .reduce((sum, part, index) => sum + part * [0.229, 0.6917, 0.0793][index]!, 0);
      const ratio = (a: readonly number[], b: readonly number[]): number => {
        const [low, high] = [light(a), light(b)].sort((x, y) => x - y) as [number, number];
        return (high + 0.05) / (low + 0.05);
      };
      const wrong: string[] = [];
      let texts = 0;
      const rows = [...document.querySelectorAll<HTMLElement>('table.problems tr:has(> td.id)')].slice(0, 7);
      const fills = rows.map((row) => {
        const box = row.getBoundingClientRect();
        const cells = [...row.children].filter((cell) => cell.checkVisibility());
        const seen = painted(behind(row));
        for (const cell of cells)
          if (painted(behind(cell)).join() !== seen.join()) wrong.push(`${cell.className} hides the fill of its row`);
        const holder = row.closest('[data-oc-table-holder]')?.getBoundingClientRect();
        if (holder && (box.left - holder.left > 1.5 || holder.right - box.right > 1.5))
          wrong.push(
            `the row stops ${String(box.left - holder.left)} and ${String(holder.right - box.right)} px short`,
          );
        if (row.matches('.accepted-problem, .rejected-problem')) {
          const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const parent = node.parentElement!;
            if (
              !node.textContent?.trim() ||
              !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })
            )
              continue;
            const style = getComputedStyle(parent);
            if (parseFloat(style.fontSize) === 0) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            if (range.getBoundingClientRect().width < 2) continue;
            texts += 1;
            const back = behind(parent);
            const reached = ratio(painted([...back, style.color], opacityOf(parent)), painted(back));
            if (reached < textFloor)
              wrong.push(
                `"${node.textContent.trim().slice(0, 20)}" (${parent.className || parent.tagName}) ${reached.toFixed(2)}`,
              );
          }
          for (const icon of row.querySelectorAll('svg, .oc-ico')) {
            const holder = icon.parentElement!;
            if (!icon.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
            const back = behind(holder);
            const reached = ratio(painted([...back, getComputedStyle(icon).color], opacityOf(icon)), painted(back));
            if (reached < tileFloor)
              wrong.push(`the icon in ${holder.className || holder.tagName} ${reached.toFixed(2)}`);
          }
          const tile = row.querySelector('.oc-problem-tile');
          if (tile) {
            const style = getComputedStyle(tile);
            const ring = /(?:rgba?|oklab|oklch|color)\([^)]*\)/.exec(style.boxShadow)?.[0];
            const edge = style.boxShadow !== 'none' && ring ? painted([ring]) : painted(behind(tile));
            const reached = ratio(edge, seen);
            if (reached < tileFloor) wrong.push(`the tile ${reached.toFixed(2)}`);
          }
        }
        return { state: row.className.match(/accepted|rejected/)?.[0] ?? '', fill: seen.join() };
      });
      return { fills, wrong: [...new Set(wrong)], texts };
    },
    [TEXT_FLOOR, TILE_FLOOR] as const,
  );

/** Waits until the pointer is on this row, or on none, and the shades have stopped moving: a tab in the back draws late. */
async function settleOn(page: Page, hovered: number | null): Promise<void> {
  await page.waitForFunction((index) => {
    const rows = [...document.querySelectorAll('table.problems tr:has(> td.id)')];
    const isMoving = rows.some((row) => row.getAnimations().some((shade) => shade.playState === 'running'));
    return !isMoving && rows.findIndex((row) => row.matches(':hover')) === (index ?? -1);
  }, hovered);
}

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 1440, height: 900 }, scale: out ? 2 : 1, keepProfile: false });
await lab.context.addInitScript('globalThis.__name = (f) => f');

async function judge(name: keyof typeof PAGES, theme: string): Promise<void> {
  const { page } = await openLabPage(lab.context, PAGES[name], theme, async (tab) => {
    const session = await lab.context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin() && url.pathname === PAGES[name],
      async (route) => {
        const answer = await route.fetch();
        return route.fulfill({ response: answer, body: withStates(await answer.text()) });
      },
    );
  });
  const table = page.locator('.datatable:has(table.problems)').first();
  const screen = await lab.context.newCDPSession(page);
  const normalShade = new Map<number, string>();
  for (const [gamut, width] of GAMUTS.flatMap((each) => [1440, 390].map((wide) => [each, wide] as const))) {
    const at = `${name} ${theme} ${gamut} ${String(width)}`;
    await screen.send('Emulation.setEmulatedMedia', { features: [{ name: 'color-gamut', value: gamut }] });
    const add = (fault: string): number => faults.push(`${at}: ${fault}`);
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    await settleOn(page, null);
    const { fills, wrong, texts } = await readRows(page);
    judgedTexts += texts;
    const of = (state: string): Set<string> =>
      new Set(fills.filter((row) => row.state === state).map((row) => row.fill));
    if (theme === 'classic') {
      if (await page.evaluate(() => document.documentElement.hasAttribute('data-oc-problem-rows'))) add('has the fill');
    } else {
      wrong.forEach(add);
      const shades = [of('accepted'), of('rejected'), of('')];
      if (shades.some((seen) => seen.size !== 1) || new Set(shades.flatMap((seen) => [...seen])).size !== 3)
        add(`not one shade for each state: ${JSON.stringify(fills)}`);
      const shade = [...of('accepted'), ...of('rejected')].join(' ');
      if (gamut === 'srgb') normalShade.set(width, shade);
      else if (shade === normalShade.get(width)) add('the fills are no richer than on a normal screen');
      const line = await page.evaluate(() => {
        const [row] = document.querySelectorAll('table.problems tr.accepted-problem');
        const cell = row!.querySelector('td:not(.id)')!;
        return getComputedStyle(cell).boxShadow + getComputedStyle(row!).borderBottomWidth;
      });
      if (line === 'none0px') add('no line between two filled rows');
      const heights = await page.evaluate(() => {
        const height = (): string =>
          [...document.querySelectorAll('table.problems tr')].map((row) => row.getBoundingClientRect().height).join();
        const root = document.documentElement;
        const filled = height();
        root.removeAttribute('data-oc-problem-rows');
        const plain = height();
        root.setAttribute('data-oc-problem-rows', 'filled');
        return [filled, plain];
      });
      if (heights[0] !== heights[1]) add(`the fill changes a row height: ${heights.join(' and ')}`);
      for (const [state, index] of [
        ['rejected', 2],
        ['accepted', 1],
      ] as const) {
        await page
          .locator('table.problems tr:has(> td.id)')
          .nth(index)
          .hover({ position: { x: 4, y: 4 } });
        await page.waitForTimeout(250);
        await settleOn(page, index);
        const hovered = await readRows(page);
        for (const fault of hovered.wrong) add(`${state}, under the pointer: ${fault}`);
        if (hovered.fills[index]?.fill === fills[index]?.fill) add(`${state}: a row under the pointer keeps its shade`);
      }
    }
    if (out) {
      const box = await table.boundingBox();
      if (!box) throw new Error(`${at} has no table`);
      const height = Math.min(box.height + 8, name === 'contest' ? 620 : 420);
      await page.screenshot({
        path: join(out, `${name}-${theme}-${String(width)}${gamut === 'p3' ? '-p3' : ''}.png`),
        fullPage: true,
        clip: {
          x: Math.max(0, box.x - 8),
          y: box.y + (await page.evaluate(() => scrollY)) - 8,
          width: box.width + 16,
          height,
        },
      });
    }
  }
  await page.close();
}

const jobs = [...themes, 'classic'].flatMap((theme) =>
  (Object.keys(PAGES) as (keyof typeof PAGES)[]).map((name) => () => judge(name, theme)),
);
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  }),
);
await lab.close();
for (const fault of faults) console.error(fault);
console.log(JSON.stringify({ themes: themes.length, texts: judgedTexts, faults: faults.length }));
if (faults.length) process.exitCode = 1;
