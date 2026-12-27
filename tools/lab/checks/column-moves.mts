/**
 * Codeforces lets a person drag the columns of a table to another place and hide them with Ctrl+Alt+click. This check
 * does both on every table of the captured pages, through Codeforces' own script: each column to the first, the second
 * and the last place and back, then hidden and shown. After each step the head and the cells of every column share
 * their edges, the tags of a problem list start on one line, every column keeps its alignment and weight, no text is
 * newly cut, no two cells overlap, nothing scrolls sideways, and the table keeps its outer edges. At the end the
 * picture of the table equals the one from the start. One column of each table is also dragged with the mouse, and
 * while it is held the head under the pointer shows where it will stand. Exits with an error when a rule breaks.
 *
 * pnpm exec tsx tools/lab/checks/column-moves.mts <lab build> [--out <folder>] [--pages problemset,ratings]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { Page } from 'playwright';
import { PNG } from 'pngjs';

import { ensureMirror, launchLab, openLabPage } from '../browser';
import { resolvePagePath, selectLabPages } from '../pages';
import { readFixtureIndex } from '../paths';

/** Every captured page with a table that Codeforces makes movable and a look of ours draws with a head. */
const PAGES = [
  'problemset',
  'problemset-tag',
  'favourites',
  'contest',
  'gym-contest',
  'problemset-status',
  'contest-status',
  'contest-my',
  'submissions',
  'contest-standings',
  'contest-friends',
  'problemset-standings',
  'ratings',
  'ratings-friends',
  'contests',
  'gyms',
  'user-contests',
  'groups',
  'lists',
  'edu',
  'talks',
];
const WIDTHS = [1672, 1319, 360];
const THEMES = ['overclock-dark', 'overclock-light'];
const TABS = 4;
/** The edge of a glyph is drawn a little lighter or darker from one picture to the next. */
const RASTER_NOISE = 48;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, pages: { type: 'string' } },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });

interface ColumnBox {
  readonly name: string;
  /** How far the head starts and ends from its cells. */
  readonly start: number;
  readonly end: number;
  /** The edge on which the head and the cells of the column stand. */
  readonly align: string;
  readonly look: string;
}

interface TableState {
  readonly columns: readonly ColumnBox[];
  readonly left: number;
  readonly right: number;
  /** The room between the text and the two ends of the table. */
  readonly roomBefore: number;
  readonly roomAfter: number;
  /** The least padding of the cells at the two ends. */
  readonly edgePadding: number;
  readonly cut: readonly string[];
  readonly overlaps: readonly string[];
  readonly tagStarts: readonly number[];
  readonly scroll: number;
  readonly order: readonly number[];
}

/** Runs in the page. Reads the table with the mark `data-check-table`. */
function readTable(): TableState {
  const table = document.querySelector<HTMLTableElement>('table[data-check-table]')!;
  const heads = [...table.rows[0]!.children] as HTMLElement[];
  const isShown = (cell: Element): boolean => getComputedStyle(cell).display !== 'none';
  const rows = [...table.rows].slice(1, 40).filter((row) => row.children.length === heads.length && isShown(row));
  /** A cell that is only a name for its parts has no box of its own. */
  const boxOf = (cell: Element): DOMRect => {
    if (getComputedStyle(cell).display !== 'contents') return cell.getBoundingClientRect();
    return (cell.querySelector('[data-oc-contest-title]') ?? cell).getBoundingClientRect();
  };
  const contentOf = (cell: Element): DOMRect | null => {
    const range = document.createRange();
    const boxes: DOMRect[] = [];
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!node.nodeValue?.trim() || !parent?.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }))
        continue;
      if (parent.closest('.oc-row-tools, .oc-sr-only')) continue;
      range.selectNodeContents(node);
      // A cut text ends where the box that cuts it ends.
      let clip: Element | null = parent;
      // An inline box cuts nothing, whatever its overflow says.
      while (clip && clip !== cell) {
        const { overflowX, display } = getComputedStyle(clip);
        if (overflowX !== 'visible' && display !== 'inline') break;
        clip = clip.parentElement;
      }
      const clipBox = clip?.getBoundingClientRect();
      const padding = clip ? getComputedStyle(clip) : null;
      const edge = clipBox && {
        left: clipBox.left + parseFloat(padding?.paddingLeft ?? '0'),
        right: clipBox.right - parseFloat(padding?.paddingRight ?? '0'),
      };
      for (const box of range.getClientRects()) {
        const isCut = edge !== undefined && clip !== null && getComputedStyle(clip).overflowX !== 'visible';
        const left = isCut ? Math.max(box.left, edge.left) : box.left;
        const right = isCut ? Math.min(box.right, edge.right) : box.right;
        if (right - left > 1 && box.height > 1) boxes.push(new DOMRect(left, box.top, right - left, box.height));
      }
    }
    if (!boxes.length) return null;
    const left = Math.min(...boxes.map((box) => box.left));
    const top = Math.min(...boxes.map((box) => box.top));
    return new DOMRect(
      left,
      top,
      Math.max(...boxes.map((box) => box.right)) - left,
      Math.max(...boxes.map((box) => box.bottom)) - top,
    );
  };
  const columns = heads.flatMap((head, index) => {
    if (!isShown(head) || !head.getClientRects().length) return [];
    const cells = rows.map((row) => row.children[index]!).filter((cell) => isShown(cell) && boxOf(cell).width > 0);
    const [first] = cells;
    if (!first) return [];
    const box = head.getBoundingClientRect();
    const style = getComputedStyle(first);
    return {
      name: head.dataset.checkColumn ?? '',
      start: Math.max(...cells.map((cell) => boxOf(cell).left - box.left)),
      end: Math.max(...cells.map((cell) => box.right - boxOf(cell).right)),
      align: style.textAlign,
      look: `${style.textAlign} ${style.fontWeight} ${style.fontSize} head ${getComputedStyle(head).textAlign}`,
    };
  });
  const nameOf = (index: number): string => heads[index]!.dataset.checkColumn ?? '';
  const isCut = (part: Element): boolean =>
    part.scrollWidth > part.clientWidth + 1 && part.clientWidth > 0 && getComputedStyle(part).overflowX === 'hidden';
  const cut = rows.flatMap((row) =>
    [...row.children].flatMap((cell, index) =>
      [cell, ...cell.querySelectorAll('*')]
        .filter((part) => part.textContent.trim() && isCut(part))
        .map((part) => `${nameOf(index)}: ${part.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)}`),
    ),
  );
  const overlaps: string[] = [];
  let roomBefore = Infinity;
  let roomAfter = Infinity;
  const frame = table.getBoundingClientRect();
  for (const row of [table.rows[0]!, ...rows]) {
    const parts = [...row.children].flatMap((cell, index) => {
      const box = isShown(cell) ? contentOf(cell) : null;
      return box ? [{ box, name: nameOf(index) }] : [];
    });
    for (const { box } of parts) {
      roomBefore = Math.min(roomBefore, box.left - frame.left);
      roomAfter = Math.min(roomAfter, frame.right - box.right);
    }
    parts.forEach(({ box, name }, at) => {
      for (const other of parts.slice(at + 1)) {
        const across = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
        const down = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
        if (across > 1 && down > 1) overlaps.push(`${name} and ${other.name}`);
      }
    });
  }
  const holder = table.parentElement!;
  const shownCells = [...(rows[0]?.children ?? [])].filter(isShown);
  const [firstCell, lastCell] = [shownCells[0], shownCells[shownCells.length - 1]];
  return {
    columns,
    left: frame.left,
    right: frame.right,
    roomBefore,
    roomAfter,
    edgePadding: Math.min(
      firstCell ? parseFloat(getComputedStyle(firstCell).paddingLeft) : 0,
      lastCell ? parseFloat(getComputedStyle(lastCell).paddingRight) : 0,
    ),
    cut,
    overlaps: [...new Set(overlaps)],
    tagStarts: rows.flatMap((row) => {
      const tags = row.querySelector('[data-oc-row-tags]');
      return tags?.getClientRects().length ? [tags.getBoundingClientRect().left] : [];
    }),
    scroll: Math.max(
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
      holder.scrollWidth - holder.clientWidth,
    ),
    order: heads.map((head) => Number(head.dataset.checkAt)),
  };
}

/** Runs in the page: what a drag of the head at `from` to the head at `to` sends to the page. */
async function dragColumn([from, to]: readonly [number, number]): Promise<void> {
  const heads = document.querySelector<HTMLTableElement>('table[data-check-table]')!.rows[0]!.children;
  const dataTransfer = new DataTransfer();
  const send = (head: Element, type: string): void => {
    head.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
  };
  const [source, target] = [heads[from]!, heads[to]!];
  send(source, 'dragstart');
  send(target, 'dragover');
  send(target, 'drop');
  send(source, 'dragend');
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
}

/** Runs in the page. On a Mac a real Ctrl+click is a right click and never reaches the script of Codeforces. */
async function toggleColumn(at: number): Promise<void> {
  const head = document.querySelector<HTMLTableElement>('table[data-check-table]')!.rows[0]!.children[at]!;
  head.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true, altKey: true }));
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
}

const faults: string[] = [];
let steps = 0;
let tables = 0;

function compare(where: string, start: TableState, now: TableState): void {
  steps++;
  const fault = (text: string): void => void faults.push(`${where}: ${text}`);
  for (const column of now.columns) {
    const before = start.columns.find(({ name }) => name === column.name);
    if (!before) continue;
    if (!/right|end/.test(column.align) && Math.abs(column.start - before.start) > 1)
      fault(`"${column.name}" starts ${column.start.toFixed(1)} px from its head, was ${before.start.toFixed(1)}`);
    if (!/left|start/.test(column.align) && Math.abs(column.end - before.end) > 1)
      fault(`"${column.name}" ends ${column.end.toFixed(1)} px from its head, was ${before.end.toFixed(1)}`);
    if (column.look !== before.look) fault(`"${column.name}" is ${column.look}, was ${before.look}`);
  }
  if (Math.abs(now.left - start.left) > 1) fault(`the table starts ${(now.left - start.left).toFixed(1)} px off`);
  if (now.right - start.right > 1) fault(`the table ends ${(now.right - start.right).toFixed(1)} px further right`);
  if (now.edgePadding < start.edgePadding - 4)
    fault(`the outer cells have ${String(now.edgePadding)} px of padding, had ${String(start.edgePadding)}`);
  if (now.roomBefore < Math.min(start.roomBefore, start.edgePadding) - 4)
    fault(
      `text stands ${now.roomBefore.toFixed(1)} px from the start of the table, was ${start.roomBefore.toFixed(1)}`,
    );
  if (now.roomAfter < Math.min(start.roomAfter, start.edgePadding) - 4)
    fault(`text stands ${now.roomAfter.toFixed(1)} px from the end of the table, was ${start.roomAfter.toFixed(1)}`);
  if (now.scroll > start.scroll + 1) fault(`${String(now.scroll)} px of sideways scroll, was ${String(start.scroll)}`);
  const newlyCut = now.cut.filter((text) => !start.cut.includes(text));
  if (newlyCut.length) fault(`${String(newlyCut.length)} texts newly cut, such as ${newlyCut[0] ?? ''}`);
  for (const pair of now.overlaps) if (!start.overlaps.includes(pair)) fault(`${pair} overlap`);
  const spread = now.tagStarts.length ? Math.max(...now.tagStarts) - Math.min(...now.tagStarts) : 0;
  if (spread > 0.5) fault(`the tags start on ${spread.toFixed(1)} px of different places`);
}

/** Clocks count down between two pictures, and the words before them move with the width of the digits. */
const WITHOUT_CLOCKS =
  '.countdown, [data-until], [data-oc-contest-opens], [data-oc-contest-note] { visibility: hidden !important; }';
const pictureOf = async (page: Page): Promise<PNG> =>
  PNG.sync.read(
    await page.locator('table[data-check-table]').screenshot({ animations: 'disabled', style: WITHOUT_CLOCKS }),
  );

/** Parts such as the emblems of a contest are drawn when they come near the window, so the first picture settles. */
async function settledPicture(page: Page): Promise<PNG> {
  let last = await pictureOf(page);
  for (let turn = 0; turn < 8; turn++) {
    await page.waitForTimeout(150);
    const next = await pictureOf(page);
    if (!differenceOf(last, next)) return next;
    last = next;
  }
  return last;
}

/** What differs between two pictures, or null. */
function differenceOf(a: PNG, b: PNG): string | null {
  if (a.width !== b.width || a.height !== b.height)
    return `${String(b.width)} x ${String(b.height)} px, was ${String(a.width)} x ${String(a.height)}`;
  let count = 0;
  let [left, top, right, bottom] = [Infinity, Infinity, 0, 0];
  for (let i = 0; i < a.data.length; i += 4) {
    if (![0, 1, 2].some((part) => Math.abs((a.data[i + part] ?? 0) - (b.data[i + part] ?? 0)) > RASTER_NOISE)) continue;
    count++;
    const [x, y] = [(i / 4) % a.width, Math.floor(i / 4 / a.width)];
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  }
  return count
    ? `${String(count)} pixels differ, from ${String(left)}, ${String(top)} to ${String(right)}, ${String(bottom)}`
    : null;
}

/** A drag with the mouse, so the browser itself sends the events. */
async function checkMouseDrag(page: Page, where: string, picture: string): Promise<void> {
  const heads = page.locator('table[data-check-table] tr:first-child > th:visible');
  // The script of a table that sorts cancels every press on its heads, so on the site a mouse cannot drag there.
  const at = await heads.evaluateAll((all) => {
    const { jQuery } = window as unknown as {
      jQuery: { _data(element: Element, name: 'events'): Record<string, unknown> | undefined };
    };
    return all.slice(0, -1).findIndex((head) => !jQuery._data(head, 'events')?.mousedown);
  });
  if (at < 0) return;
  const [from, to] = [heads.nth(at), heads.nth(at + 1)];
  await from.scrollIntoViewIfNeeded();
  const placeOf = (head: Element): number => (head as HTMLTableCellElement).cellIndex;
  const places = [await from.evaluate(placeOf), await to.evaluate(placeOf)] as const;
  const [a, b] = [await from.boundingBox(), await to.boundingBox()];
  if (!a || !b) return;
  const order = (): Promise<string[]> =>
    heads.evaluateAll((all) => all.map((head) => (head as HTMLElement).dataset.checkColumn ?? ''));
  const start = await order();
  await page.mouse.move(a.x + 4, a.y + a.height / 2);
  const cursor = await from.evaluate((head) => getComputedStyle(head).cursor);
  if (cursor !== 'grab') faults.push(`${where}: the pointer over a head is "${cursor}"`);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
  await page.waitForTimeout(100);
  const landing = await to.evaluate((head) => {
    const line = getComputedStyle(head, '::after');
    return [head.dataset.ocColLanding, line.width, line.backgroundColor].join(' ');
  });
  if (!/^after 2px (?!rgba\(0, 0, 0, 0\))/.test(landing)) faults.push(`${where}: no landing line, "${landing}"`);
  if (out) await page.screenshot({ path: join(out, `${picture}-drag.png`) });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const moved = await order();
  if (moved[at] !== start[at + 1] || moved[at + 1] !== start[at])
    faults.push(`${where}: the mouse did not move the column`);
  if (await page.locator('[data-oc-col-landing], [data-oc-col-dragged]').count())
    faults.push(`${where}: a mark of the drag stays`);
  await page.evaluate(dragColumn, [places[1], places[0]] as const);
  await page.mouse.move(0, 0);
}

async function checkTable(page: Page, where: string, picture: string): Promise<void> {
  const before = await settledPicture(page);
  const start = await page.evaluate(readTable);
  const count = start.order.length;
  if (start.columns.length < 2) return;
  tables++;
  const save = async (name: string): Promise<void> => {
    if (out && where.includes('dark')) await page.screenshot({ path: join(out, `${picture}-${name}.png`) });
  };
  const sorting = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('table[data-check-table] th.header')].map(
      (head) => head.dataset.checkColumn ?? '',
    ),
  );
  const alwaysShown: string[] = [];
  for (const { name } of start.columns) {
    const from = await page.evaluate(
      (column) =>
        [...document.querySelector<HTMLTableElement>('table[data-check-table]')!.rows[0]!.children].findIndex(
          (head) => (head as HTMLElement).dataset.checkColumn === column,
        ),
      name,
    );
    const places = { first: 0, second: 1, last: count - 1 };
    for (const [label, to] of Object.entries(places)) {
      if (from === to) continue;
      await page.evaluate(dragColumn, [from, to] as const);
      const moved = await page.evaluate(readTable);
      if (moved.order[to] !== start.order[from]) faults.push(`${where}: "${name}" did not move to the ${label} place`);
      compare(`${where}, "${name}" ${label}`, start, moved);
      if (label === 'second') await save(`${name}-second`);
      await page.evaluate(dragColumn, [to, from] as const);
    }
    // On a table that sorts by its heads, the sorting takes the click before the script that hides.
    if (sorting.includes(name)) continue;
    await page.evaluate(toggleColumn, from);
    const hidden = await page.evaluate(readTable);
    if (hidden.columns.some((column) => column.name === name)) alwaysShown.push(name);
    compare(`${where}, "${name}" hidden`, start, hidden);
    await page.evaluate(toggleColumn, from);
  }
  // Where a Columns button stands, the one column that says what a row is about comes back at once (D234).
  const mayStay = (await page.locator('.oc-columns-button').count()) ? 1 : 0;
  if (alwaysShown.length > mayStay) faults.push(`${where}: "${alwaysShown.join('", "')}" cannot be hidden`);
  const end = await page.evaluate(readTable);
  if (end.order.join() !== start.order.join()) faults.push(`${where}: the columns are not back in their order`);
  const after = await settledPicture(page);
  const difference = differenceOf(before, after);
  if (!difference) return;
  faults.push(`${where}, every column back: ${difference}`);
  if (!out) return;
  writeFileSync(join(out, `${picture}-start.png`), PNG.sync.write(before));
  writeFileSync(join(out, `${picture}-back.png`), PNG.sync.write(after));
}

await ensureMirror();
const { vars } = readFixtureIndex();
const jobs = selectLabPages(options.pages?.split(',') ?? PAGES).flatMap((page) =>
  THEMES.map((theme) => ({ page, theme })),
);

/** A browser of its own: tabs of one profile share the columns a person chose for tables of one kind (D234). */
async function run(): Promise<void> {
  const lab = await launchLab({
    build: build ?? '',
    viewport: { width: 1672, height: 1000 },
    scale: 1,
    keepProfile: false,
    cpuRaster: true,
    userSettings: false,
  });
  // tsx wraps named functions in this helper, which the page does not have.
  await lab.context.addInitScript('globalThis.__name = (f) => f');
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const { page, theme } = job;
    const { page: tab } = await openLabPage(lab.context, resolvePagePath(page, vars), theme);
    // The site answers a click on a head with a message over the page, and its button to the top floats over the table.
    await tab.addStyleTag({ content: '.jGrowl, #jGrowl, .button-up { display: none !important; }' });
    const found = await tab.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLTableElement>('.datatable table')].filter(
        (table) => table.getClientRects().length > 0 && table.rows.length > 1,
      );
      all.forEach((table, index) => {
        table.dataset.checkIndex = String(index);
        const seen = new Map<string, number>();
        [...(table.rows[0]?.children ?? [])].forEach((head, at) => {
          const text = ((head as HTMLElement).dataset.ocCol ?? head.textContent.trim()) || String(at + 1);
          const turn = (seen.get(text) ?? 0) + 1;
          seen.set(text, turn);
          (head as HTMLElement).dataset.checkColumn = turn > 1 ? `${text}-${String(turn)}` : text;
          (head as HTMLElement).dataset.checkAt = String(at);
        });
      });
      return all.map((table) => (table.rows[0]?.querySelector('th[draggable="true"]') ? table.rows.length : 0));
    });
    if (!found.some(Boolean)) faults.push(`${theme} ${page.id}: no movable table`);
    for (const width of WIDTHS) {
      await tab.setViewportSize({ width, height: 1000 });
      // The rows of a contest list are drawn as they come near the window, and one drawn is higher.
      await tab.evaluate(async () => {
        for (let top = 0; top < document.documentElement.scrollHeight; top += 600) {
          scrollTo({ top, behavior: 'instant' });
          await new Promise((done) => setTimeout(done, 40));
        }
        scrollTo({ top: 0, behavior: 'instant' });
      });
      await tab.waitForTimeout(300);
      for (const [index, rows] of found.entries()) {
        if (!rows) continue;
        await tab.evaluate((at) => {
          for (const table of document.querySelectorAll('table[data-check-table]'))
            delete (table as HTMLElement).dataset.checkTable;
          document.querySelector<HTMLElement>(`table[data-check-index="${String(at)}"]`)!.dataset.checkTable = '';
        }, index);
        const where = `${theme} ${page.id}${index ? ` table ${String(index + 1)}` : ''} ${String(width)}`;
        const picture = `${page.id}-${String(index + 1)}-${String(width)}`;
        await checkTable(tab, where, picture);
        if (width === WIDTHS[0]) await checkMouseDrag(tab, where, `${theme}-${picture}`);
      }
    }
    await tab.close();
  }
  await lab.close();
}
await Promise.all(Array.from({ length: TABS }, run));

console.log(`${String(tables)} tables, ${String(steps)} steps, ${String(faults.length)} faults`);
for (const fault of faults.slice(0, 60)) console.log(`  ${fault}`);
if (faults.length || !tables) process.exitCode = 1;
