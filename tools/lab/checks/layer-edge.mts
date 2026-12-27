/**
 * Looks at the right end of the window while a layer of Overclock is open, with scrollbars that take 15 px. Opens
 * Customize Overclock, its Logo credits, Notes, the palette, the palette over Customize Overclock and My practice, on
 * a page that scrolls and on one that fits in the window, at 1440 and 390 px, in Overclock Dark and Light. The shadow
 * of a sheet and a dimmed page must go on to the edge with no step. The page behind must stand at the same place before,
 * while the layer is open, after Esc, and after the back and the forward button. Exits with an error on a fault, and
 * without a result when the browser draws its scrollbars over the page.
 *
 * pnpm exec tsx tools/lab/checks/layer-edge.mts <lab build> [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';
import { PNG } from 'pngjs';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { OWN_VIEWS } from '../classic-views';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

const WIDTHS = [1440, 390];
const HEIGHT = 900;
/** The room of the scrollbar and some of the page beside it. */
const EDGE_PX = 30;
/** So much two neighbours in a soft shadow differ. The hard edge had 3 in Dark and 10 in Light. */
const SOFT_STEP: Readonly<Record<string, number>> = { 'overclock-dark': 2, 'overclock-light': 3 };

const faults: string[] = [];
let judged = 0;
function expect(isTrue: boolean, fault: string): void {
  judged++;
  if (!isTrue) faults.push(fault);
}

const view = (name: string): ((page: Page) => Promise<void>) => {
  const open = OWN_VIEWS.find((own) => own.name === name)?.open;
  if (!open) throw new Error(`no view "${name}"`);
  return open;
};

interface LayerCase {
  readonly name: string;
  readonly selector: string;
  readonly open: (page: Page) => Promise<void>;
  /** A sheet stands at the edge itself, so only what is right of it counts. */
  readonly isSheet: boolean;
  readonly escapes: number;
}

const SETTINGS = '.oc-settings-panel[open]';
const LAYERS: readonly LayerCase[] = [
  { name: 'customize', selector: SETTINGS, open: view('Customize panel'), isSheet: true, escapes: 1 },
  {
    name: 'credits',
    selector: 'dialog.oc-sheet[open]:not(.oc-settings-panel)',
    async open(page) {
      await view('Customize panel')(page);
      await page.locator(SETTINGS).waitFor();
      await page.getByRole('button', { name: 'Logo credits' }).click();
    },
    isSheet: true,
    escapes: 2,
  },
  {
    name: 'notes',
    selector: 'dialog.oc-sheet[open]:has(.oc-notes)',
    open: view('Notes'),
    isSheet: true,
    escapes: 1,
  },
  {
    name: 'palette',
    selector: 'dialog.oc-palette[open]',
    open: view('command palette'),
    isSheet: false,
    escapes: 1,
  },
  {
    name: 'palette-over-customize',
    selector: 'dialog.oc-palette[open]',
    async open(page) {
      await view('Customize panel')(page);
      await page.locator(SETTINGS).waitFor();
      await view('command palette')(page);
    },
    isSheet: true,
    escapes: 2,
  },
  {
    name: 'practice',
    selector: 'main.oc-practice',
    async open(page) {
      await page.evaluate(() => {
        location.hash = '#oc-practice';
      });
    },
    isSheet: false,
    escapes: 1,
  },
];

interface Place {
  /** Left, top and width of the parts of the page. */
  readonly parts: readonly string[];
  readonly scroll: number;
  readonly room: number;
  readonly scrolls: boolean;
  readonly style: string;
}

const placeOf = (page: Page): Promise<Place> =>
  page.evaluate(() => {
    const { style } = document.documentElement;
    return {
      parts: ['body', 'header.oc-bar', '#pageContent', '#sidebar', '#pageContent table'].map((name) => {
        const box = document.querySelector(name)?.getBoundingClientRect();
        return `${name} ${box ? [box.left, box.top, box.width].join(' ') : 'none'}`;
      }),
      scroll: scrollY,
      room: innerWidth - document.documentElement.getBoundingClientRect().width,
      scrolls: document.documentElement.scrollHeight > innerHeight,
      style: [style.overflow, style.marginRight, style.getPropertyValue('scrollbar-gutter')].join('|'),
    };
  });

/** What of the page moved, for a report. */
const movesOf = (before: Place, now: Place): string[] => [
  ...now.parts.filter((part, at) => part !== before.parts[at]).map((part) => `now ${part}`),
  ...(now.scroll === before.scroll ? [] : [`scrolled from ${String(before.scroll)} to ${String(now.scroll)}`]),
];

interface Step {
  readonly x: number;
  readonly y: number;
  readonly levels: number;
}

/** The largest difference between two neighbours in a row, right of `from`, in the middle of the height. */
function worstStep(picture: Buffer, from: number): Step {
  const { data, width, height } = PNG.sync.read(picture);
  let worst: Step = { x: 0, y: 0, levels: 0 };
  for (let y = Math.round(height * 0.3); y < height * 0.8; y += 5) {
    for (let x = from; x < width - 1; x++) {
      const at = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const levels = Math.abs((data[at + channel] ?? 0) - (data[at + 4 + channel] ?? 0));
        if (levels > worst.levels) worst = { x, y, levels };
      }
    }
  }
  return worst;
}

async function close(page: Page, { escapes }: LayerCase): Promise<void> {
  for (let press = 0; press < escapes; press++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
}

async function judge(page: Page, layer: LayerCase, where: string, name: string, softStep: number): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const isPractice = layer.name === 'practice';
  await page.evaluate(() => {
    scrollTo(0, 300);
  });
  await page.waitForTimeout(300);
  const before = await placeOf(page);
  if (before.scrolls || width >= 500)
    expect(before.room === 15, `${where}: the scrollbar has ${String(before.room)} px, so this judges nothing`);
  await layer.open(page);
  await page.locator(layer.selector).waitFor({ timeout: 15_000 });
  await page.waitForTimeout(700);
  const picture = await page.screenshot({ scale: 'css' });
  if (out) await page.screenshot({ path: join(out, `${name}.png`) });
  const box = await page.locator(layer.isSheet ? 'dialog.oc-sheet[open]' : layer.selector).boundingBox();
  // Two pixels more, for the line around the layer.
  const rightOfLayer = Math.ceil((box?.x ?? 0) + (box?.width ?? 0)) + 2;
  const from = layer.isSheet ? rightOfLayer : Math.max(rightOfLayer, width - EDGE_PX);
  // My practice covers the page and scrolls by itself, so its own scrollbar stands at the edge.
  if (!isPractice) {
    expect(from < width - 2, `${where}: nothing of the page is left beside the layer`);
    const { x, y, levels } = worstStep(picture, from);
    console.error(`${where}: largest step ${String(levels)} at ${String(x)}, ${String(y)}`);
    expect(levels <= softStep, `${where}: a step of ${String(levels)} levels at ${String(x)}, ${String(y)}`);
    const moves = movesOf(before, await placeOf(page));
    // Under 500 px our looks keep no room (D194): such a window is a phone, whose scrollbar takes none.
    if (layer.isSheet || width >= 500)
      expect(moves.length === 0, `${where}: the page moves under it: ${moves.join('; ')}`);
  }
  await close(page, layer);
  const after = await placeOf(page);
  expect(
    JSON.stringify(after) === JSON.stringify(before),
    `${where}: after Esc: ${movesOf(before, after).join('; ')} ${after.style}, room ${String(after.room)}`,
  );
  if (!layer.isSheet) return;
  // Away with the layer open, and back. Chrome may give the page back as it was left, with the layer.
  await layer.open(page);
  await page.locator(layer.selector).waitFor({ timeout: 15_000 });
  await page.goBack();
  await page.goForward();
  await page.waitForTimeout(2500);
  if (await page.locator(layer.selector).count()) await close(page, layer);
  const back = await placeOf(page);
  expect(
    JSON.stringify(back) === JSON.stringify(before),
    `${where}: after back and forward: ${movesOf(before, back).join('; ')} ${back.style}, room ${String(back.room)}`,
  );
}

/** The bar of Zen mode is fixed to the window, not laid out in the page. */
async function judgeZen(page: Page, where: string): Promise<void> {
  if (!(await page.locator('html[data-oc-zen]').count())) await page.keyboard.press('z');
  await page.locator('.oc-zen-bar').waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  const read = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.oc-zen-bar > *, .oc-zen-leave, .problem-statement')]
        .filter((part) => part.checkVisibility())
        .map((part) => {
          const { left, right, top } = part.getBoundingClientRect();
          return `${part.classList.item(0) ?? part.localName} ${[left, right, top].join(' ')}`;
        }),
    );
  const before = await read();
  await view('Customize panel')(page);
  await page.locator(SETTINGS).waitFor();
  await page.waitForTimeout(700);
  const during = await read();
  expect(before.length > 2, `${where}: too little of Zen mode is in view`);
  const moved = during.filter((part, at) => part !== before[at]);
  expect(moved.length === 0, `${where}: moves under Customize Overclock: ${moved.join('; ')}`);
}

await ensureMirror();
for (const width of WIDTHS) {
  const lab = await launchLab({
    build,
    viewport: { width, height: HEIGHT },
    pageScrollbars: true,
    scale: 1,
    keepProfile: false,
  });
  try {
    for (const theme of ['overclock-dark', 'overclock-light']) {
      for (const path of ['/problemset', '/this-page-does-not-exist']) {
        for (const layer of LAYERS) {
          const where = `${theme}, ${path}, ${String(width)} px, ${layer.name}`;
          const { page } = await openLabPage(lab.context, path, theme);
          try {
            await judge(
              page,
              layer,
              where,
              `${theme}-${path.slice(1)}-${String(width)}-${layer.name}`,
              SOFT_STEP[theme] ?? 0,
            );
          } catch (error) {
            expect(false, `${where}: ${String(error).slice(0, 200)}`);
          }
          await page.close();
        }
      }
      if (width < 500) continue;
      const { page } = await openLabPage(lab.context, '/problemset/problem/4/A', theme);
      await judgeZen(page, `${theme}, ${String(width)} px, Zen mode`);
      await page.close();
    }
  } finally {
    await lab.close();
  }
}
console.log(JSON.stringify({ ok: faults.length === 0, judged, faults }, null, 2));
if (faults.length) process.exitCode = 1;
