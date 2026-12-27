/**
 * Checks the "+N" of a problem row (D231) with real clicks and keys: it opens one panel with every tag of the row, inside
 * the window at the first, a middle and the last visible row; no row moves; a second click, Escape, a click outside and a
 * scroll of the page close it; Tab walks through the tags and the list keys do nothing meanwhile; hidden tags have no
 * "+N" until they are revealed. A name that fits has no ellipsis. With `--base` the lists at rest equal that build.
 * Exits with an error when any of it fails.
 *
 * pnpm exec tsx tools/lab/checks/row-tags.mts <lab build> [--base <lab build>] [--out <dir>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';
import { PNG } from 'pngjs';

import { ensureMirror, launchLab } from '../browser';
import { openSavedLook, saveLook } from './saved-look.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { base: { type: 'string' }, out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (options.out) mkdirSync(options.out, { recursive: true });

const THEMES = ['overclock-dark', 'overclock-light'];
const WIDTHS = [1672, 1319, 360];
const PATHS = ['/problemset', '/problemset/page/2', '/problemset?tags=greedy'];
const MORE = 'table.problems .oc-more-tags';
const PANEL = '.oc-tagpop:popover-open';

const faults: string[] = [];
let steps = 0;

const openLab = async (
  name: string,
  theme: string,
  width: number,
  settings = {},
): Promise<Awaited<ReturnType<typeof launchLab>>> => {
  const lab = await launchLab({
    build: name,
    viewport: { width, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
  });
  await lab.context.addInitScript('globalThis.__name = (f) => f');
  await saveLook(lab.context, { theme, ...settings });
  return lab;
};

const isOpen = async (page: Page): Promise<boolean> => (await page.locator(PANEL).count()) === 1;
const rowTops = (page: Page): Promise<string> =>
  page.evaluate(() =>
    [...document.querySelectorAll('table.problems tr')].map((row) => row.getBoundingClientRect().top).join(),
  );
/** Longer than the panel takes to come or go. */
const settled = (page: Page): Promise<void> => page.waitForTimeout(300);

async function judge(page: Page, name: string, theme: string, width: number): Promise<void> {
  const expect = (what: string, isRight: boolean, seen?: unknown): void => {
    steps++;
    if (!isRight) faults.push(`${name}: ${what}${seen === undefined ? '' : `, ${JSON.stringify(seen)}`}`);
  };
  await page.locator('table.problems [data-oc-row-tags]').first().waitFor();
  await settled(page);
  const cut = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('table.problems td[data-oc-col="name"] > div:first-child')].flatMap(
      (box) => {
        const link = box.querySelector('a');
        const tools = box.querySelector<HTMLElement>('.oc-peek-btn');
        const room = box.getBoundingClientRect().right;
        if (!link || !tools?.getClientRects().length) return [];
        // With the name whole, the button may not stand on its line past the end of the box: that draws an ellipsis.
        const isOnLine = Math.abs(tools.getBoundingClientRect().top - box.getBoundingClientRect().top) < 8;
        return link.getBoundingClientRect().right <= room && isOnLine && tools.getBoundingClientRect().right > room + 1
          ? [link.textContent.trim()]
          : [];
      },
    ),
  );
  expect('a name that fits is cut for the peek button', cut.length === 0, cut);
  const buttons = page.locator(MORE);
  const inView = await buttons.evaluateAll((all) =>
    all.flatMap((button, index) => {
      const box = button.getBoundingClientRect();
      return box.width && box.top > 60 && box.bottom < innerHeight ? [index] : [];
    }),
  );
  if (inView.length < 3) {
    expect('there are three rows with "+N" in the window', false, inView.length);
    return;
  }
  const picked = [inView[0], inView[Math.floor(inView.length / 2)], inView[inView.length - 1]];
  for (const [at, index] of picked.entries()) {
    const button = buttons.nth(index ?? 0);
    await button.evaluate((node) => {
      node.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    await settled(page);
    const tags = await button.evaluate((node) => {
      const links = [...(node.parentElement?.querySelectorAll('a') ?? [])];
      return [...new Set(links.map((link) => link.href))];
    });
    expect('the name says how many tags', (await button.getAttribute('aria-label')) === `Show all ${tags.length} tags`);
    const hit = await button.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
      const answers = (dx: number, dy: number): boolean => document.elementFromPoint(x + dx, y + dy) === node;
      return [answers(-13, 0), answers(13, 0), answers(0, -11), answers(0, 11)];
    });
    expect('it answers in 28 by 24 px', hit.every(Boolean), hit);
    const before = await rowTops(page);
    await button.click();
    await settled(page);
    expect('a click opens the panel', await isOpen(page));
    if (!(await isOpen(page))) return;
    const panel = await page.locator(PANEL).evaluate((node) => {
      const box = node.getBoundingClientRect();
      return {
        links: [...node.querySelectorAll('a')].map((link) => link.href),
        isInside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        width: Math.round(box.width),
        isWhole: node.scrollHeight <= node.clientHeight + 1,
        box: [box.left, box.top, box.right, box.bottom],
      };
    });
    const place = await button.boundingBox();
    expect('every tag of the row is in the panel', panel.links.join() === tags.join(), [panel.links, tags]);
    expect('the panel is whole inside the window', panel.isInside && panel.isWhole, panel.box);
    expect('the panel is 240 to 320 px wide', panel.width >= 240 && panel.width <= 320, panel.width);
    const [, top = 0, , bottom = 0] = panel.box;
    expect(
      'the panel leaves its button free',
      !!place && (top >= place.y + place.height || bottom <= place.y),
      panel.box,
    );
    expect('no row moves', (await rowTops(page)) === before);
    if (options.out && at !== 1)
      await page.screenshot({
        path: join(options.out, `${theme}-${String(width)}-${at === 0 ? 'first' : 'last'}.png`),
      });

    await button.click();
    await settled(page);
    expect('a second click closes it', !(await isOpen(page)));
  }

  const [first, second] = [buttons.nth(picked[0] ?? 0), buttons.nth(picked[1] ?? 0)];
  await first.click();
  await settled(page);
  const address = page.url();
  for (const key of ['j', 'k', 'Tab']) await page.keyboard.press(key);
  const focus = await page.evaluate(() => {
    const links = [...document.querySelectorAll('.oc-tagpop a')];
    return [links.indexOf(document.activeElement as Element), document.querySelectorAll('.oc-row-focus').length];
  });
  expect('Tab goes to the second tag and the list keys do nothing', focus.join() === '1,0', focus);
  await page.keyboard.press('Escape');
  await settled(page);
  expect('Escape closes it', !(await isOpen(page)));
  expect('the focus goes back to the button', await first.evaluate((node) => document.activeElement === node));
  await page.keyboard.press('Enter');
  await settled(page);
  expect('Enter opens it', await isOpen(page));
  await second.click();
  await settled(page);
  expect('the button of another row opens its own tags', (await isOpen(page)) && (await isExpanded(second)));
  expect('one button is open', (await page.locator(`${MORE}[aria-expanded="true"]`).count()) === 1);
  await page.mouse.click(4, 500);
  await settled(page);
  expect('a click outside closes it', !(await isOpen(page)));
  await second.click();
  await settled(page);
  await page.mouse.move(width / 2, 450);
  await page.mouse.wheel(0, 200);
  await settled(page);
  expect('a scroll closes it', !(await isOpen(page)));
  expect('the page is the same', page.url() === address);
}

const isExpanded = async (button: ReturnType<Page['locator']>): Promise<boolean> =>
  (await button.getAttribute('aria-expanded')) === 'true';

async function restOf(name: string, theme: string, width: number, path: string): Promise<PNG> {
  const lab = await openLab(name, theme, width);
  const page = await openSavedLook(lab.context, path);
  await page.locator('table.problems [data-oc-row-tags]').first().waitFor();
  await page.waitForTimeout(1500);
  await page.mouse.move(0, 0);
  const picture = await page.locator('table.problems').screenshot({
    animations: 'disabled',
    // The names are judged on their own: a build from before D231 cuts some that fit.
    style: '.jGrowl, #jGrowl, .button-up, td[data-oc-col="name"] > div:first-child { visibility: hidden !important; }',
  });
  await lab.close();
  return PNG.sync.read(picture);
}

await ensureMirror();
await Promise.all(
  THEMES.map(async (theme) => {
    for (const width of WIDTHS) {
      const lab = await openLab(build, theme, width);
      try {
        for (const path of width === 1319 ? PATHS : PATHS.slice(0, 1)) {
          const page = await openSavedLook(lab.context, path);
          await judge(page, `${theme} ${String(width)} ${path}`, `${theme}${path === PATHS[0] ? '' : '-more'}`, width);
          await page.close();
        }
      } finally {
        await lab.close();
      }
      if (!options.base || width === 360) continue;
      const [now, before] = [
        await restOf(build, theme, width, '/problemset'),
        await restOf(options.base, theme, width, '/problemset'),
      ];
      steps++;
      const isSame = now.width === before.width && now.height === before.height && now.data.equals(before.data);
      if (!isSame) faults.push(`${theme} ${String(width)}: the list at rest is not the one of ${options.base}`);
    }
  }),
);

const lab = await openLab(build, 'overclock-dark', 1319, { hideTags: true });
const page = await openSavedLook(lab.context, '/problemset');
await page.locator('.oc-tagpill').first().waitFor();
await settled(page);
steps += 2;
if (await page.locator(MORE).count()) faults.push('hidden tags: a row says "+N" before it is revealed');
const many = page.locator('.oc-tagpill:has(i:nth-of-type(4))').first();
const row = page.locator('table.problems tr').filter({ has: many }).first();
const id = await row.locator('td').first().innerText();
await many.click();
await settled(page);
const shown = page.locator('table.problems tr').filter({ hasText: id.trim().split(/\s+/)[0] ?? '' });
if (!(await shown.locator('.oc-more-tags').count())) faults.push('hidden tags: a revealed row has no "+N"');
await lab.close();

console.log(`${String(steps)} steps, ${String(faults.length)} faults`);
for (const fault of faults) console.log(`  ${fault}`);
if (steps < 100) throw new Error('hardly anything was judged');
if (faults.length) process.exitCode = 1;
