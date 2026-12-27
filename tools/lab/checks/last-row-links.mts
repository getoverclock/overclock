/**
 * Checks the colors of links in tables (D214). On every lab page, in Overclock Dark and Light, a link in the last row of
 * a table has the color of the same link one row above, and every handle in a table has the color of its rank.
 * Codeforces marks each cell of the last data row with the class `bottom`, so a rule on that class colors data. Exits
 * with an error when a link differs, and when no link or no handle was compared.
 *
 * pnpm exec tsx tools/lab/checks/last-row-links.mts <lab build>
 *   [--themes overclock-dark,overclock-light] [--pages <ids>]
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';

import { ensureMirror, launchLab } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { LAB_DIR } from '../paths';
import { openSavedLook, saveLook } from './saved-look.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    themes: { type: 'string', default: 'overclock-dark,overclock-light' },
    pages: { type: 'string' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

interface Judged {
  readonly faults: string[];
  readonly links: number;
  readonly handles: number;
}

const judge = (page: Page): Promise<Judged> =>
  page.evaluate(() => {
    const faults: string[] = [];
    const colorOf = (element: Element): string => getComputedStyle(element).color;
    const isDrawn = (element: Element): boolean => element.checkVisibility({ checkVisibilityCSS: true });
    const linksOf = (cell: Element | undefined): Element[] => [...(cell?.querySelectorAll('a') ?? [])].filter(isDrawn);
    const isHandle = (link: Element): boolean => link.classList.contains('rated-user');

    // A solved or tried problem has a filled row with an ink of its own (D250), so all rows are judged without a state.
    const still = document.createElement('style');
    still.textContent = '* { transition: none !important; }';
    document.head.append(still);
    for (const row of document.querySelectorAll('.datatable tr'))
      row.classList.remove('accepted-problem', 'rejected-problem');

    let links = 0;
    for (const table of document.querySelectorAll<HTMLTableElement>('.datatable table')) {
      const rows = [...table.rows].filter((row) => row.querySelector('td') !== null);
      const last = rows.at(-1);
      const above = rows.at(-2);
      if (!last || last.cells.length !== above?.cells.length) continue;
      [...last.cells].forEach((cell, column) => {
        const twins = linksOf(above.cells[column]).filter((link) => !isHandle(link));
        for (const link of linksOf(cell)) {
          const twin = twins.find(({ className }) => className === link.className);
          if (isHandle(link) || !twin) continue;
          links++;
          if (colorOf(link) !== colorOf(twin))
            faults.push(
              `column ${String(column + 1)}: the last link is ${colorOf(link)}, the one above ${colorOf(twin)}`,
            );
        }
      });
    }

    const rankColors = new Map<string, string>();
    const rankColor = (rank: string): string => {
      const known = rankColors.get(rank);
      if (known) return known;
      const probe = document.createElement('a');
      probe.className = `rated-user ${rank}`;
      document.querySelector('#pageContent')?.append(probe);
      const color = colorOf(probe);
      probe.remove();
      rankColors.set(rank, color);
      return color;
    };
    let handles = 0;
    for (const handle of document.querySelectorAll('.datatable td a.rated-user')) {
      const rank = [...handle.classList].find((name) => name.startsWith('user-'));
      // On a tinted row the contrast guard moves a rank color a little, so that it can be read there.
      if (!rank || !isDrawn(handle) || handle.hasAttribute('data-oc-orig-color')) continue;
      handles++;
      if (colorOf(handle) !== rankColor(rank))
        faults.push(`a handle with ${rank} is ${colorOf(handle)}, its rank is ${rankColor(rank)}`);
    }
    return { faults, links, handles };
  });

await ensureMirror();
const index = JSON.parse(readFileSync(join(LAB_DIR, 'fixtures', 'index.json'), 'utf8')) as {
  vars?: Record<string, string>;
};
const found: string[] = [];
let pages = 0;
let faultyPages = 0;
let links = 0;
let handles = 0;
await Promise.all(
  options.themes.split(',').map(async (theme) => {
    const lab = await launchLab({
      build,
      viewport: { width: 1440, height: 900 },
      scale: 1,
      keepProfile: false,
      userSettings: false,
    });
    await lab.context.addInitScript('globalThis.__name = (f) => f');
    try {
      await saveLook(lab.context, { theme });
      for (const { id, path } of selectLabPages(options.pages?.split(','))) {
        const page = await openSavedLook(lab.context, resolvePagePath({ id, path, label: id }, index.vars ?? {}));
        const result = await judge(page);
        pages++;
        links += result.links;
        handles += result.handles;
        if (result.faults.length) faultyPages++;
        found.push(...result.faults.map((fault) => `${theme} ${id}: ${fault}`));
        await page.close();
      }
    } finally {
      await lab.close();
    }
  }),
);
for (const fault of found) console.error(fault);
if (!links || !handles) throw new Error('no link or no handle of a table was seen, so nothing was judged');
console.log(JSON.stringify({ ok: found.length === 0, pages, faultyPages, links, handles, faults: found.length }));
process.exit(found.length === 0 ? 0 : 1);
