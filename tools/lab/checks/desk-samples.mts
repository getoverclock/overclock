/**
 * Checks how Desk shares the height of its right side (D280): the samples take what they need, the code box keeps at
 * least its head, 5 lines and its foot, and gets all the rest. It exchanges the samples of one problem for none, one,
 * three, six, some of few lines, long lines and a huge one, and loads each at five window sizes. It fails when samples
 * that fit are not whole, when they scroll before the code box is at its least, when the foot of the code box is out of
 * view, when the side itself scrolls, and when "More below" does not follow what is under the edge.
 * Then: every palette theme, zoom of 80 to 125 percent, a window that changes its size, long code, a dragged height over
 * a reload and a double click, the keys, a run with a failed sample, a running round, and the site's check in the card.
 *
 * pnpm exec tsx tools/lab/checks/desk-samples.mts <lab build> [--out <folder for pictures>] [--sizes-only] [--theme <id>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { PALETTE_THEMES } from '../../../src/themes/palette-themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { addCheckStandIn } from '../check-stand-in';
import { withRoundRunning } from '../derived-round';
import { DESK_PROBLEM_PATH, DESK_PROBLEMS, type DeskProblem, routeDeskProblem } from '../desk-problems';
import { labOrigin } from '../paths';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    'sizes-only': { type: 'boolean', default: false },
    theme: { type: 'string', default: 'overclock-dark' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out, theme: mainTheme } = options;
if (out) mkdirSync(out, { recursive: true });

const SIZES = [
  [1280, 586],
  [1366, 640],
  [1536, 730],
  [1440, 800],
  [1920, 950],
] as const;
/** `--oc-split-code-min` of Desk, and the lines of code it leaves room for. */
const CODE_MIN = 160;
const CODE_LINES = 5;
const RUNNING = 2294;
/** Saved writes to the settings wait 400 ms after the line moved. */
const SAVED_MS = 900;
const LINE = '.oc-split-line--samples';

const faults: string[] = [];
let judged = 0;
const expect = (ok: boolean, what: string): void => {
  judged++;
  if (!ok) faults.push(what);
};

const look = (page: Page) =>
  page.evaluate(() => {
    const need = (selector: string): HTMLElement => {
      const found = document.querySelector<HTMLElement>(selector);
      if (!found) throw new Error(`no ${selector}`);
      return found;
    };
    const list = need('.oc-side-samples');
    const area = list.getBoundingClientRect();
    const card = need('.oc-submit > .oc-editor-card').getBoundingClientRect();
    const foot = need('.oc-submit .oc-editor-card__foot').getBoundingClientRect();
    const text = need('.oc-submit .oc-editor__text');
    const style = getComputedStyle(text);
    const work = need('.oc-work-side');
    const over = parseFloat(getComputedStyle(work).paddingTop);
    const samples = [...list.querySelectorAll('.oc-side-sample')].map((sample) => sample.getBoundingClientRect());
    const more = document.querySelector('.oc-side-label__more');
    return {
      side: work.clientHeight - over,
      sideScrolls: work.scrollHeight - work.clientHeight,
      samples: area.height,
      content: list.scrollHeight,
      whole: samples.filter((sample) => sample.top >= area.top - 1 && sample.bottom <= area.bottom + 1).length,
      count: samples.length,
      scrolled: list.scrollTop,
      code: card.height,
      codeTop: card.top,
      /** What a slim row must not have: a sideways scroll, a second row for its name, mark or Copy, a part over the text. */
      brokenRows: [...list.querySelectorAll('.oc-side-sample[data-oc-slim] .oc-test-field')].filter((field) => {
        const row = field.getBoundingClientRect();
        const text = field.querySelector('.oc-test-field__text');
        const words = document.createRange();
        words.selectNodeContents(field.querySelector('.oc-test-field__lines') ?? field);
        const parts = [...field.querySelectorAll('.oc-test-field__test, .oc-tests__mark, .oc-button')].map((part) =>
          part.getBoundingClientRect(),
        );
        const glyphs = [...words.getClientRects()].filter((rect) => rect.width > 0 && rect.width < row.width - 40);
        return (
          !text ||
          text.scrollWidth > text.clientWidth ||
          parts.some((part) => Math.abs(part.top + part.height / 2 - row.top - 18) > 3) ||
          parts.some((part, i) =>
            parts.some((other, j) => j > i && part.left < other.right && other.left < part.right),
          ) ||
          parts.some((part) => glyphs.some((glyph) => glyph.left < part.right && glyph.right > part.left))
        );
      }).length,
      lines:
        (text.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) /
        parseFloat(style.lineHeight),
      footInView: foot.top > 0 && foot.bottom <= document.documentElement.clientHeight,
      saysMore: !!more && getComputedStyle(more).visibility === 'visible',
    };
  });
type Desk = Awaited<ReturnType<typeof look>>;

const inShort = (desk: Desk): string =>
  `${String(desk.whole)} of ${String(desk.count)} whole, samples ${String(Math.round(desk.samples))} px, code ${String(Math.round(desk.code))} px, ${desk.lines.toFixed(1)} lines`;

/** The rule itself. `least` is the least height of the card, more than usual while the site's check stands in it. */
function judge(desk: Desk, at: string, least = CODE_MIN): void {
  const said = `${at}: ${inShort(desk)}`;
  const scrolls = desk.content > desk.samples + 1;
  expect(desk.footInView, `${said}; the foot of the code box is out of view`);
  expect(desk.brokenRows === 0, `${said}; ${String(desk.brokenRows)} slim rows are broken`);
  expect(desk.sideScrolls <= 0, `${said}; the side scrolls by ${String(desk.sideScrolls)} px`);
  expect(desk.lines >= CODE_LINES - 0.05, `${said}; fewer than ${String(CODE_LINES)} lines of code`);
  if (scrolls) expect(desk.code <= least + 1, `${said}; the samples scroll while the code box has room to give`);
  else expect(desk.whole === desk.count, `${said}; a sample is not whole`);
  const isAtEnd = desk.content - desk.samples - desk.scrolled <= 1;
  expect(desk.saysMore === (scrolls && !isAtEnd), `${said}; "More below" is ${desk.saysMore ? 'there' : 'away'}`);
}

await ensureMirror();
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  pageScrollbars: true,
});
await lab.context.addInitScript('globalThis.__name = (fn) => fn;');

const open = async (
  problem: DeskProblem,
  [width, height]: readonly [number, number],
  { theme = mainTheme, pins = '' } = {},
): Promise<Page> => {
  const path = `${DESK_PROBLEM_PATH}#oc-layout=desk${pins}`;
  const { page } = await openLabPage(lab.context, path, theme, async (tab) => {
    await tab.setViewportSize({ width, height });
    await routeDeskProblem(tab, problem);
  });
  return page;
};
const picture = async (page: Page, name: string): Promise<void> => {
  if (out) await page.screenshot({ path: join(out, `${name}.png`) });
};

const table: Record<string, string> = {};
const names = Object.keys(DESK_PROBLEMS) as DeskProblem[];

async function checkSizes(): Promise<void> {
  for (const name of names)
    for (const size of SIZES) {
      const page = await open(name, size);
      const desk = await look(page);
      const at = `${name} at ${size.join('x')}`;
      table[at] = inShort(desk);
      judge(desk, at);
      await picture(page, `${name}-${size.join('x')}`);
      await page.close();
    }
}

async function checkThemes(): Promise<void> {
  for (const { id } of PALETTE_THEMES) {
    const page = await open('three', [1536, 730], { theme: id });
    judge(await look(page), `theme ${id}`);
    await picture(page, `theme-${id}`);
    await page.close();
  }
}

/** Zoom gives the page a window of other CSS pixels, so a window of that size draws the same layout. */
async function checkZoomAndResize(): Promise<void> {
  const page = await open('three', [1536, 730]);
  for (const zoom of [0.8, 0.9, 1.1, 1.25]) {
    await page.setViewportSize({ width: Math.round(1536 / zoom), height: Math.round(730 / zoom) });
    await page.waitForTimeout(200);
    judge(await look(page), `three, zoom ${String(zoom * 100)}%`);
    await picture(page, `zoom-${String(zoom * 100)}`);
  }
  await page.setViewportSize({ width: 1024, height: 730 });
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 1536, height: 730 });
  await page.waitForTimeout(200);
  judge(await look(page), 'three, back from a window without two sides');

  const before = await look(page);
  await page.fill(
    '.oc-submit .oc-editor__text',
    Array.from({ length: 300 }, (_, i) => `int a${String(i)};`).join('\n'),
  );
  await page.waitForTimeout(300);
  const after = await look(page);
  expect(
    after.codeTop === before.codeTop && after.code === before.code,
    `300 lines of code move the code box: ${inShort(before)}, then ${inShort(after)}`,
  );
  await page.close();
}

async function checkDragAndKeys(): Promise<void> {
  let page = await open('sixOfFewLines', [1536, 730]);
  const rest = await look(page);
  const strip = await page.locator(LINE).boundingBox();
  if (!strip) throw new Error('no line under the samples');
  const [x, y] = [strip.x + strip.width / 2, strip.y + strip.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 120, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(SAVED_MS);
  const dragged = await look(page);
  expect(Math.abs(dragged.samples - (rest.samples - 120)) <= 1, `a drag of 120 px up gives ${inShort(dragged)}`);
  await page.close();

  page = await open('sixOfFewLines', [1536, 730]);
  const kept = await look(page);
  expect(Math.abs(kept.samples - dragged.samples) <= 1, `after a reload the dragged height is ${inShort(kept)}`);
  await picture(page, 'dragged');
  await page.click('.oc-side-label__fit');
  await page.waitForTimeout(SAVED_MS);
  judge(await look(page), 'after "Fit samples"');
  expect(!(await page.locator('.oc-side-label__fit').isVisible()), '"Fit samples" stays at the automatic height');
  await page.focus(LINE);
  await page.keyboard.press('Shift+ArrowUp');
  await page.waitForTimeout(100);
  expect(await page.locator('.oc-side-label__fit').isVisible(), 'a height set with a key shows no "Fit samples"');
  await page.dblclick(LINE, { position: { x: 8, y: 8 } });
  await page.waitForTimeout(SAVED_MS);
  judge(await look(page), 'after a double click on the line');

  await page.focus('.oc-side-label__more');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const next = await look(page);
  expect(next.scrolled > 0, 'Enter on "More below" does not scroll the samples');
  await page.evaluate(() => document.querySelector('.oc-side-samples')?.scrollTo(0, 9999));
  await page.waitForTimeout(200);
  expect(!(await look(page)).saysMore, '"More below" stays at the end of the samples');
  await page.focus(LINE);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(100);
  const pressed = await look(page);
  expect(Math.abs(pressed.samples - (rest.samples - 16)) <= 1, `Up on the line gives ${inShort(pressed)}`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(SAVED_MS);
  judge(await look(page), 'after Enter on the line');

  await page.evaluate(() => {
    document.querySelector<HTMLElement>('.oc-submit')?.focus();
  });
  const rings = await page.evaluate(() =>
    ['.oc-submit', '.oc-submit > .oc-editor-card'].map(
      (part) => getComputedStyle(document.querySelector(part) ?? document.body).outlineStyle,
    ),
  );
  expect(rings.join() === 'none,none', `the focused box and its card have the rings ${rings.join(' and ')}`);
  await picture(page, 'focus-ring');
  await page.close();
}

async function checkRun(): Promise<void> {
  for (const problem of ['three', 'sixOfFewLines', 'longLines'] as const)
    for (const size of [SIZES[0], SIZES[2], [1120, 730]] as const) {
      const page = await open(problem, size, { pins: '&oc-run=failed' });
      await page.waitForTimeout(300);
      const at = `${problem} at ${size.join('x')} after a run`;
      const desk = await look(page);
      expect(desk.brokenRows === 0, `${at}: ${String(desk.brokenRows)} slim rows are broken`);
      expect(desk.footInView && desk.sideScrolls <= 0, `${at}: ${inShort(desk)}; the code box is not whole`);
      const failed = await page.evaluate(() => {
        const list = document.querySelector('.oc-side-samples')?.getBoundingClientRect();
        const cards = document.querySelectorAll('.oc-side-sample[data-oc-failed]');
        const box = cards[0]?.getBoundingClientRect();
        const output = cards[0]?.querySelectorAll('.oc-test-field')[2]?.getBoundingClientRect();
        return {
          count: cards.length,
          topInView: !!list && !!box && box.top >= list.top - 1 && box.top < list.bottom,
          outputInView: !!list && !!output && output.top >= list.top - 1 && output.top + 40 <= list.bottom,
          cutHeads: [...(cards[0]?.querySelectorAll('.oc-test-field__head') ?? [])].filter(
            (head) => head.scrollWidth > head.clientWidth + 1,
          ).length,
          rows: [...document.querySelectorAll('.oc-run')].filter((row) => row.getClientRects().length).length,
        };
      });
      expect(failed.count === 1 && failed.topInView, `${at}: the failed sample is not in view`);
      expect(failed.outputInView, `${at}: the output of the failed sample is not in view`);
      expect(failed.cutHeads === 0, `${at}: ${String(failed.cutHeads)} heads of the failed sample are cut`);
      expect(failed.rows === 0, `${at}: the results show twice`);
      await picture(page, `run-${problem}-${size.join('x')}`);
      await page.close();
    }
}

async function checkRunningRound(): Promise<void> {
  const path = `/contest/${String(RUNNING)}/problem/A`;
  const { page } = await openLabPage(lab.context, `${path}#oc-layout=desk`, mainTheme, async (tab) => {
    await tab.setViewportSize({ width: 1536, height: 730 });
    const session = await lab.context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin() && url.pathname === path,
      async (route) => {
        const answer = await route.fetch();
        await route.fulfill({ response: answer, body: withRoundRunning(await answer.text(), RUNNING) });
      },
    );
  });
  judge(await look(page), 'a running round');
  await page.setViewportSize({ width: 1120, height: 730 });
  await page.waitForTimeout(200);
  judge(await look(page), 'a running round in the narrowest window with two sides');
  await picture(page, 'running-round-1120');
  await page.close();
}

/** Last, because the stand-in changes every page of the browser. */
async function checkSiteCheck(): Promise<void> {
  await addCheckStandIn(lab.context, { solves: 'button' });
  for (const [width, height] of [SIZES[2], SIZES[3]]) {
    const { page } = await openLabPage(lab.context, `${DESK_PROBLEM_PATH}#oc-layout=desk`, mainTheme, (tab) =>
      tab.setViewportSize({ width, height }),
    );
    await page.locator('.oc-check:not([hidden])').waitFor();
    await page.waitForTimeout(500);
    const row = (await page.locator('.oc-check').boundingBox())?.height ?? 0;
    expect(row > 100, `the row of the check is ${String(row)} px high`);
    judge(await look(page), `the site's check at ${String(width)}x${String(height)}`, CODE_MIN + row);
    await picture(page, `site-check-${String(width)}x${String(height)}`);
    await page.close();
  }
}

try {
  await checkSizes();
  if (!options['sizes-only'])
    for (const part of [checkThemes, checkZoomAndResize, checkDragAndKeys, checkRun, checkRunningRound, checkSiteCheck])
      await part().catch((error: unknown) => faults.push(`${part.name} stopped: ${String(error)}`));
} catch (error) {
  faults.push(`stopped: ${String(error)}`);
} finally {
  await lab.close();
}
console.log(JSON.stringify({ ok: !faults.length, build, judged, table, faults }, null, 2));
if (faults.length) process.exitCode = 1;
