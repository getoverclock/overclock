/**
 * Checks the page numbers under lists. On every lab page with a pager, at 1366 and 390 px in Overclock Dark and Light,
 * each page number, page range, arrow and "..." is one line of text inside its own box, no two of them overlap, and
 * none stands outside the window. Exits with an error on a fault, and when no page range of the standings was seen.
 *
 * pnpm exec tsx tools/lab/checks/pagers.mts <lab build>
 *   [--themes overclock-dark,overclock-light] [--widths 1366,390] [--pages <ids>] [--out <folder for pictures>]
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { ensureMirror, launchLab } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { LAB_DIR } from '../paths';
import { openSavedLook, saveLook } from './saved-look.mjs';

const PAGER = 'div.pagination, .custom-links-pagination';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    themes: { type: 'string', default: 'overclock-dark,overclock-light' },
    widths: { type: 'string', default: '1366,390' },
    pages: { type: 'string' },
    out: { type: 'string' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

interface Judged {
  readonly faults: string[];
  readonly items: number;
  readonly ranges: number;
}

const judge = (page: Page): Promise<Judged> =>
  page.evaluate((pager) => {
    const faults: string[] = [];
    const drawn: { words: string; text: DOMRect }[] = [];
    let ranges = 0;
    // An item with a link in it is judged by the link.
    const items = [...document.querySelectorAll(pager)].flatMap((box) =>
      [...box.querySelectorAll('a, .inactive, .page-index, li')].filter(
        (item) => !item.querySelector('a, .inactive, .page-index') && item.textContent.trim(),
      ),
    );
    for (const item of items) {
      if (!item.checkVisibility({ checkVisibilityCSS: true })) continue;
      const words = item.textContent.trim().replaceAll(/\s+/g, '');
      const lines: DOMRect[] = [];
      const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        lines.push(...range.getClientRects());
      }
      const left = Math.min(...lines.map((line) => line.left));
      const top = Math.min(...lines.map((line) => line.top));
      const text = new DOMRect(
        left,
        top,
        Math.max(...lines.map((line) => line.right)) - left,
        Math.max(...lines.map((line) => line.bottom)) - top,
      );
      if (/\d-\d/.test(words)) ranges++;
      if (Math.max(...lines.map((line) => line.top)) >= Math.min(...lines.map((line) => line.bottom)))
        faults.push(`"${words}" is not one line, its text is ${Math.round(text.height)} px high`);
      const box = item.getBoundingClientRect();
      if (
        text.top < box.top - 1 ||
        text.bottom > box.bottom + 1 ||
        text.left < box.left - 1 ||
        text.right > box.right + 1
      )
        faults.push(`the text of "${words}" leaves its box`);
      if (text.left < 0 || text.right > document.documentElement.clientWidth)
        faults.push(`"${words}" leaves the window`);
      for (const other of drawn)
        if (
          text.left < other.text.right - 1 &&
          other.text.left < text.right - 1 &&
          text.top < other.text.bottom - 1 &&
          other.text.top < text.bottom - 1
        )
          faults.push(`"${words}" runs into "${other.words}"`);
      drawn.push({ words, text });
    }
    return { faults, items: drawn.length, ranges };
  }, PAGER);

/** True when the saved page has a pager, so the others are not opened. */
function hasPager(id: string): boolean {
  const file = join(LAB_DIR, 'fixtures', `${id}.html`);
  return !existsSync(file) || /class="(?:pagination|custom-links-pagination)"/.test(readFileSync(file, 'utf8'));
}

await ensureMirror();
const index = JSON.parse(readFileSync(join(LAB_DIR, 'fixtures', 'index.json'), 'utf8')) as {
  vars?: Record<string, string>;
};
const labPages = selectLabPages(options.pages?.split(',')).filter(({ id }) => hasPager(id));
const found: string[] = [];
let items = 0;
let ranges = 0;
const lab = await launchLab({
  build,
  viewport: { width: 1366, height: 768 },
  scale: 1,
  keepProfile: false,
  userSettings: false,
});
await lab.context.addInitScript('globalThis.__name = (f) => f');
try {
  for (const theme of options.themes.split(',')) {
    await saveLook(lab.context, { theme });
    for (const { id, path } of labPages) {
      const page = await openSavedLook(lab.context, resolvePagePath({ id, path, label: id }, index.vars ?? {}));
      for (const width of options.widths.split(',')) {
        await page.setViewportSize({ width: Number(width), height: 768 });
        await page.waitForTimeout(300);
        const result = await judge(page);
        items += result.items;
        ranges += result.ranges;
        found.push(...result.faults.map((fault) => `${theme} ${id} ${width} px: ${fault}`));
        const pager = page.locator(PAGER).filter({ visible: true }).last();
        if (options.out && (await pager.count()))
          await pager.screenshot({ path: join(options.out, `${id}-${theme}-${width}.png`) });
      }
      await page.close();
    }
  }
} finally {
  await lab.close();
}
for (const fault of found) console.error(fault);
if (!ranges) throw new Error('no page range of the standings was seen, so the pagers were not judged');
console.log(JSON.stringify({ ok: found.length === 0, pages: labPages.length, items, ranges, faults: found.length }));
process.exit(found.length === 0 ? 0 : 1);
