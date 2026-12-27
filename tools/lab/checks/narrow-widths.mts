/**
 * Checks three rows that a small width broke (D214), over many widths:
 * - facts: the hairline before the facts of a problem stands between two items of one line, and shows nowhere when the
 *   first fact starts a line. In Column, Desk and Bench.
 * - strip: the empty submit strip of Zen shows its words on one line, whole, at the narrow reading width too.
 * - friends: a cell of the Friends grid keeps the room of a handle, and a box that Codeforces adds never stands beside
 *   the grid (D217).
 * Exits with an error when a rule breaks, and when a part or a case it is about was never seen.
 *
 * pnpm exec tsx tools/lab/checks/narrow-widths.mts <lab build> [--parts facts,strip,friends] [--out <folder>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';
import { PNG } from 'pngjs';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { labOrigin } from '../paths';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { parts: { type: 'string', default: 'facts,strip,friends' }, out: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
if (options.out) mkdirSync(options.out, { recursive: true });

const THEME = 'overclock-dark';
/** The picture, the edges and the star of a cell take 80 px, so a handle of 16 letters is whole. */
const LEAST_CELL_PX = 237;

const faults: string[] = [];
const seen: Record<string, number> = {};
const count = (what: string): void => {
  seen[what] = (seen[what] ?? 0) + 1;
};

const save = async (page: Page, name: string): Promise<void> => {
  if (options.out) await page.screenshot({ path: join(options.out, `${name}.png`) });
};

/** Where the hairline is drawn, from a picture in which only the hairline has its color. */
async function hairlineAt(page: Page): Promise<{ x: number; y: number } | null> {
  const box = await page.locator('.problem-statement > .header').boundingBox();
  if (!box) return null;
  const clip = { x: Math.max(0, box.x - 40), y: box.y - 10, width: box.width + 60, height: box.height + 20 };
  const image = PNG.sync.read(await page.screenshot({ clip }));
  for (let at = 0; at < image.data.length; at += 4)
    if (image.data[at] === 255 && image.data[at + 1] === 0 && image.data[at + 2] === 255)
      return { x: clip.x + ((at / 4) % image.width), y: clip.y + Math.floor(at / 4 / image.width) };
  return null;
}

async function checkFacts(context: BrowserContext): Promise<void> {
  for (const layout of ['column', 'desk', 'bench']) {
    const { page } = await openLabPage(context, `/problemset/problem/4/A#oc-layout=${layout}`, THEME);
    await page.locator('.oc-facts > *').first().waitFor();
    await page.addStyleTag({
      content:
        '.problem-statement .oc-facts::before, .problem-statement .oc-facts > :first-child::before { background: #f0f !important; }',
    });
    // The room of the line differs by window, by the dragged line of a split and by the length of the facts, so the
    // header itself is made narrower: from a width that holds every fact to one that holds two limits.
    for (let width = 700; width >= 240; width -= 5) {
      await page.locator('.problem-statement > .header').evaluate((header, px) => {
        header.style.setProperty('max-width', `${String(px)}px`, 'important');
      }, width);
      const row = await page.evaluate(() => {
        const facts = document.querySelector('.problem-statement > .header > .oc-facts');
        const first = facts?.firstElementChild?.getBoundingClientRect();
        if (!facts || !first) return null;
        const before = [...(facts.parentElement?.children ?? [])]
          .filter((item) => item !== facts && !item.matches('.title, .oc-problem-head__tools'))
          .map((item) => item.getBoundingClientRect())
          .filter(
            (box) => box.width > 0 && box.bottom > first.top && box.top < first.bottom && box.right <= first.left,
          );
        return { left: first.left, before: before.length ? Math.max(...before.map((box) => box.right)) : null };
      });
      const where = `facts, ${layout}, a header of ${String(width)} px`;
      if (!row) {
        faults.push(`${where}: there are no facts`);
        continue;
      }
      const line = await hairlineAt(page);
      if (row.before === null) {
        count('facts that start a line');
        if (line) faults.push(`${where}: the facts start a line, and a hairline is left`);
      } else {
        count('facts after a limit');
        if (!line) faults.push(`${where}: no hairline before the facts`);
        else if (line.x < row.before + 8 || line.x > row.left - 8)
          faults.push(
            `${where}: the hairline is at ${String(line.x)}, not between ${String(row.before)} and ${String(row.left)}`,
          );
      }
    }
    await page.close();
  }
}

async function checkStrip(context: BrowserContext): Promise<void> {
  for (const reading of ['narrow', 'wide']) {
    const { page } = await openLabPage(context, `/problemset/problem/4/A#oc-reading=${reading}`, THEME);
    // Zen stays on from one page to the next.
    if (!(await page.locator('html[data-oc-zen]').count())) await page.keyboard.press('z');
    await page.locator('html[data-oc-zen~="strip"]').waitFor();
    const words = page.locator('.oc-zen-paste');
    await words.waitFor();
    for (const width of [1920, 1440, 1280, 1024, 800, 740, 700, 640]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(400);
      const fit = await words.evaluate((button) => {
        const text = document.createRange();
        text.selectNodeContents(button.firstChild ?? button);
        const box = button.getBoundingClientRect();
        const drawn = text.getBoundingClientRect();
        const key = button.querySelector('kbd')?.getBoundingClientRect();
        const isKeyDrawn = !!key?.width && key.top < box.bottom;
        const isKeyCut = isKeyDrawn && (key.right > box.right || key.bottom > box.bottom);
        const strip = button.closest('.oc-submit')?.getBoundingClientRect();
        const lines = new Set([...text.getClientRects()].map(({ top }) => Math.round(top))).size;
        return {
          words: button.textContent,
          lines,
          isKeyCut,
          cut: drawn.right - box.right,
          past: Math.max(0, (strip?.right ?? 0) - innerWidth, -(strip?.left ?? 0)),
        };
      });
      count('strips');
      const where = `strip, ${reading} at ${String(width)} px`;
      if (!fit.words) faults.push(`${where}: it has no words`);
      if (fit.lines > 1) faults.push(`${where}: its words take ${String(fit.lines)} lines`);
      if (fit.isKeyCut) faults.push(`${where}: its key hint is cut`);
      if (fit.cut > 1) faults.push(`${where}: its words are cut by ${String(Math.round(fit.cut))} px`);
      if (fit.past > 0) faults.push(`${where}: it ends past the window`);
      if (width === 1440) await save(page, `strip-${reading}`);
    }
    await page.close();
  }
}

/** A box that Overclock does not know, as Codeforces can add one to the aside of every page. */
const STREAMS =
  '<div class="roundbox sidebox borderTopRound"><div class="caption titled">&rarr; Streams</div><ul><li><a href="/blog/entry/1">Watch the round live</a></li></ul></div>';

async function checkFriends(context: BrowserContext): Promise<void> {
  for (const hasBox of [false, true]) {
    const { page } = await openLabPage(context, '/friends', THEME, async (tab) => {
      const session = await context.newCDPSession(tab);
      await session.send('Network.enable');
      await session.send('Network.setBypassServiceWorker', { bypass: true });
      if (hasBox)
        await tab.route(
          (url) => url.origin === labOrigin() && url.pathname === '/friends',
          async (route) => {
            const response = await route.fetch();
            const html = await response.text();
            await route.fulfill({
              response,
              body: html.replace(/<div id="sidebar"[^>]*>/, (aside) => aside + STREAMS),
            });
          },
        );
    });
    await page.waitForSelector('html[data-oc-friends-drawn]');
    for (const width of [1920, 1440, 1338, 1300, 1240, 1200, 1120, 1024, 1000, 900, 780, 640, 560, 480]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(300);
      const grid = await page.evaluate(() => {
        const cells = [...document.querySelectorAll('tr[data-oc-friend]')]
          .map((row) => row.getBoundingClientRect())
          .filter((box) => box.width > 0);
        const aside = document.querySelector('#sidebar')?.getBoundingClientRect();
        return {
          cell: Math.min(...cells.map((box) => box.width)),
          columns: new Set(cells.map((box) => Math.round(box.left))).size,
          isBeside: !!aside?.width && aside.left > (cells[0]?.right ?? 0),
        };
      });
      count(hasBox ? 'friends with a box' : 'friends alone');
      const where = `friends, ${hasBox ? 'with' : 'without'} a box at ${String(width)} px`;
      if (grid.isBeside) faults.push(`${where}: the box stands beside the grid`);
      if (grid.columns > 1 && grid.cell < LEAST_CELL_PX)
        faults.push(`${where}: ${String(grid.columns)} columns of ${String(Math.round(grid.cell))} px`);
      if (width === 1338) await save(page, `friends-${hasBox ? 'box' : 'alone'}`);
    }
    await page.close();
  }
}

const PARTS = {
  facts: { run: checkFacts, cases: ['facts after a limit', 'facts that start a line'] },
  strip: { run: checkStrip, cases: ['strips'] },
  friends: { run: checkFriends, cases: ['friends with a box', 'friends alone'] },
};

await ensureMirror();
const parts = Object.entries(PARTS).filter(([name]) => options.parts.split(',').includes(name));
const lab = await launchLab({
  build,
  viewport: { width: 1440, height: 900 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
try {
  for (const [, part] of parts) await part.run(lab.context);
} finally {
  await lab.close();
}
for (const fault of faults) console.error(fault);
const unseen = parts.flatMap(([, part]) => part.cases).filter((name) => !seen[name]);
if (!parts.length || unseen.length) throw new Error(`never seen, so not judged: ${unseen.join(', ') || 'any part'}`);
console.log(JSON.stringify({ ok: faults.length === 0, seen, faults: faults.length }));
process.exit(faults.length === 0 ? 0 : 1);
