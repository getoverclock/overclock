/**
 * Checks the head of every table (D200). On every lab page, in Overclock Dark and Light, it fails when two visible texts
 * or icons of one head row share space, when a head text is cut or leaves its cell, and when a text of the content or
 * the aside is smaller than the smallest text token. The tools and counts that a table draws over its head row belong
 * to that row, whatever element holds them. In the action cell of a contest the button and each line under it end on one
 * edge, inside the cell, and on the edge of the head's word. Words beside the button, and all words in a card of Board,
 * stand clear of it (D242).
 *
 * The contest list and the page of chosen contests, which the saved pages do not have (../derived-contests.ts), are
 * judged at eight widths in all four layouts, the first two layouts also with the search of the table open. The countdown
 * over the chosen contests before a round stands on the left edge of the table, its phase in the text size and its
 * time in the large digits of the next contest (D201).
 *
 * The page that Codeforces serves while a round runs is judged the same way, in each case of ROUND_PAGES (D247). On all
 * contest pages a tile has 12 px and a picture 10 px to the edges of its row (D251), the title stands clear of its tile,
 * an action cell has at most two lines, the switch offers only layouts that the page draws, and no box over the list is
 * without a contest. One to three contests are large cards over the full width with one main button each, no word of
 * them is cut, Table has no empty column, and one link to all contests stands on the first screen (D251).
 *
 * pnpm exec tsx tools/lab/checks/table-heads.mts <lab build>
 *   [--themes overclock-dark,overclock-light] [--pages <ids>] [--contests-only] [--lists contests,chosen-past,running]
 *   [--out <folder for pictures>]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { ensureMirror, launchLab, openLabPage, screenshot } from '../browser';
import { chosenContestsPath, ROUND_PAGES, roundPath, withChosenContests, withRunningRound } from '../derived-contests';
import { resolvePagePath, selectLabPages } from '../pages';
import { LAB_DIR, labOrigin } from '../paths';

const WIDTHS = [1440, 360];
const CONTEST_WIDTHS = [1920, 1672, 1440, 1337, 1120, 1024, 390, 360];
const LAYOUTS = ['lineup', 'board', 'grid', 'table'];
const LAYOUTS_WITH_SEARCH = ['lineup', 'table'];
const CONTEST_CHOICES = {
  upcoming: [2299, 2300, 2301],
  mixed: [2299, 2300, 2297, 2293],
  past: [2297, 2293],
} as const;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    themes: { type: 'string', default: 'overclock-dark,overclock-light' },
    pages: { type: 'string' },
    'contests-only': { type: 'boolean', default: false },
    lists: { type: 'string' },
    out: { type: 'string' },
  },
});
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

interface Judged {
  readonly faults: string[];
  readonly heads: number;
  readonly actionCells: number;
}

/** What is wrong on the page at the width the window has now. */
const judge = (page: Page, wantedLinksToAll: number): Promise<Judged> =>
  page.evaluate((linksToAll) => {
    interface Part {
      readonly name: string;
      readonly node: Node;
      readonly box: DOMRect;
    }
    const ICON = 'img, svg, input, button, select, [data-oc-icon], i[class*="icon"]';
    const faults = new Set<string>();
    const short = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 32);
    const px = (value: number): string => String(Math.round(value * 10) / 10);
    const seen = (element: Element | null): boolean =>
      element !== null && element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });

    /** The drawn texts and icons under `root`, each text with the box of its letters. */
    const partsOf = (root: Element, leaveOut: (element: Element) => boolean): Part[] => {
      const parts: Part[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) =>
        node instanceof Element && (leaveOut(node) || node.matches('script, style'))
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
      );
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node instanceof Text) {
          if (!node.data.replace(/\u00a0/g, ' ').trim() || !seen(node.parentElement)) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const box = range.getBoundingClientRect();
          // Smaller than a letter: a text for screen readers only, or one that a mask replaces.
          if (
            box.width > 2 &&
            box.height > 2 &&
            parseFloat(getComputedStyle(node.parentElement as Element).fontSize) > 0
          )
            parts.push({ name: `"${short(node.data)}"`, node, box });
        } else if (node instanceof Element && node.matches(ICON) && seen(node)) {
          const box = node.getBoundingClientRect();
          if (box.width > 2 && box.height > 2)
            parts.push({
              name: `<${node.localName}${node.className ? ` ${short(String(node.getAttribute('class')))}` : ''}>`,
              node,
              box,
            });
        }
      }
      return parts;
    };
    const shared = (a: DOMRect, b: DOMRect): [number, number] => [
      Math.min(a.right, b.right) - Math.max(a.left, b.left),
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
    ];

    const heads = [...document.querySelectorAll('#body tr')].filter(
      (row) => row.children.length > 1 && [...row.children].every((cell) => cell.localName === 'th') && seen(row),
    );
    for (const row of heads) {
      const table = row.closest('table') as HTMLTableElement;
      const line = row.getBoundingClientRect();
      const inCells = [...row.children].flatMap((cell) =>
        partsOf(cell, () => false).map((part) => ({ ...part, cell: cell.getBoundingClientRect(), of: cell })),
      );
      const frame = table.closest('.datatable');
      const over = frame
        ? partsOf(frame, (element) => element === table).filter(({ box }) => {
            const [x, y] = shared(box, line);
            return x > 1 && y > 1;
          })
        : [];
      const all: Part[] = [...inCells, ...over];
      all.forEach((a, index) => {
        for (const b of all.slice(index + 1)) {
          if (a.node.contains(b.node) || b.node.contains(a.node)) continue;
          const [x, y] = shared(a.box, b.box);
          if (x > 1 && y > 1) faults.add(`head: ${a.name} and ${b.name} share ${px(x)} by ${px(y)} px`);
        }
      });
      for (const { name, node, box, cell, of } of inCells) {
        if (!(node instanceof Text)) continue;
        const out = Math.max(box.right - cell.right, cell.left - box.left);
        if (out > 1) faults.add(`head: ${name} leaves its cell by ${px(out)} px`);
        for (let holder = node.parentElement; holder; holder = holder === of ? null : holder.parentElement) {
          const { overflowX } = getComputedStyle(holder);
          const edge = holder.getBoundingClientRect();
          if (overflowX !== 'visible' && box.right - edge.right > 1)
            faults.add(`head: ${name} is cut by ${px(box.right - edge.right)} px`);
        }
      }
    }

    const cells = [...document.querySelectorAll<HTMLElement>('td[data-oc-contest-cell="action"]')].filter(seen);
    for (const cell of cells) {
      const area = cell.getBoundingClientRect();
      const style = getComputedStyle(cell);
      const atRight = style.textAlign === 'right' || style.textAlign === 'end';
      const edgeOf = (box: DOMRect): number => (atRight ? box.right : box.left);
      const outer = (edges: number[]): number => (atRight ? Math.max(...edges) : Math.min(...edges));
      const ink = (root: Element): number[] => partsOf(root, () => false).map(({ box }) => edgeOf(box));
      const contest = short(cell.closest('tr')?.querySelector('[data-oc-contest-name]')?.getAttribute('title') ?? '');
      const lines: { name: string; edge: number }[] = [];
      const buttons = [...cell.querySelectorAll<HTMLElement>('[data-oc-contest-act]')].filter(
        (act) => seen(act) && act.getBoundingClientRect().height >= 24,
      );
      const filled = buttons.filter((act) => {
        const { backgroundColor, boxShadow } = getComputedStyle(act);
        return boxShadow !== 'none' || !/^rgba\(.*, 0\)$|transparent|\/ 0\)$/.test(backgroundColor);
      });
      // A button without a fill ends where its word does.
      if (buttons.length)
        lines.push({
          name: short(buttons.map((act) => act.innerText).join(' ')),
          edge: outer(
            buttons.flatMap((act) => (filled.includes(act) ? [edgeOf(act.getBoundingClientRect())] : ink(act))),
          ),
        });
      for (const under of cell.querySelectorAll('[data-oc-contest-note], [data-oc-contest-opens]')) {
        const words = partsOf(under, () => false).filter(({ node }) => node instanceof Text);
        const place = under.getBoundingClientRect();
        const beside = buttons.filter((act) => act.getBoundingClientRect().bottom > place.top + 2);
        if (buttons.length && beside.length) {
          for (const act of beside) {
            const box = act.getBoundingClientRect();
            if (words.some((word) => word.box.right > box.left - 4 && word.box.left < box.right + 4))
              faults.add(`action cell of ${contest}: the words of registration touch ${short(act.innerText)}`);
          }
          continue;
        }
        if (words.length)
          lines.push({ name: short(words.map(({ node }) => (node as Text).data).join(' ')), edge: outer(ink(under)) });
        if (words.length && atRight)
          lines.push({
            name: `the words "${short(words.map(({ node }) => (node as Text).data).join(' '))}"`,
            edge: outer(words.map(({ box }) => edgeOf(box))),
          });
      }
      const head = cell.closest('table')?.querySelector('th[data-oc-contest-head="action"]');
      if (buttons.length && head && seen(head)) {
        const words = partsOf(head, () => false).filter(({ node }) => node instanceof Text);
        if (words.length)
          lines.push({ name: 'the word of the head', edge: outer(words.map(({ box }) => edgeOf(box))) });
      }
      const [first] = lines;
      for (const { name, edge } of lines) {
        if (first && Math.abs(edge - first.edge) > 1)
          faults.add(`action cell of ${contest}: ${first.name} ends at ${px(first.edge)}, ${name} at ${px(edge)} px`);
        const out = atRight ? edge - area.right : area.left - edge;
        if (out > 1) faults.add(`action cell of ${contest}: ${name} is ${px(out)} px outside`);
      }
    }

    for (const row of document.querySelectorAll('tr[data-oc-contest-row], .oc-contest-hero')) {
      if (!seen(row)) continue;
      const tile = row.querySelector('.oc-contest-emblem:not(.oc-contest-emblem--poster)');
      const shownTile = seen(tile) ? tile : row.querySelector('.oc-contest-emblem--poster');
      const title = row.querySelector('[data-oc-contest-name], .oc-contest-hero__title');
      if (!shownTile || !title || !seen(shownTile) || !seen(title)) continue;
      const box = shownTile.getBoundingClientRect();
      for (const { name, box: words } of partsOf(title, () => false)) {
        const [x, y] = shared(box, words);
        if (x > -8 && y > -4) faults.add(`title: ${name} stands ${px(Math.max(-x, -y))} px from its tile`);
      }
    }
    const tiles = [...document.querySelectorAll<HTMLElement>('tr[data-oc-contest-row] .oc-contest-emblem')].filter(
      seen,
    );
    for (const tile of tiles) {
      const { top, bottom, width } = tile.getBoundingClientRect();
      if (Math.abs(width - 40) > 0.5) faults.add(`tile: ${px(width)} px in a row, not 40`);
      const row = tile.closest('tr');
      if (row) {
        const frame = row.getBoundingClientRect();
        const air = Math.min(tile.getBoundingClientRect().left - frame.left, top - frame.top, frame.bottom - bottom);
        if (air < 11.5) faults.add(`tile: ${px(air)} px to the edge of its row, not 12`);
        for (const face of [...row.querySelectorAll('.oc-contest-face')].filter(seen)) {
          const box = face.getBoundingClientRect();
          const near = Math.min(box.top - frame.top, frame.bottom - box.bottom);
          if (near < 10) faults.add(`picture: ${px(near)} px to the edge of its row, not 10`);
        }
      }
      const beside = row?.querySelector('[data-oc-contest-title]');
      if (row?.dataset.ocContestRow !== 'upcoming' || !beside || row.getBoundingClientRect().width < 560) continue;
      const words = beside.getBoundingClientRect();
      const off = (top + bottom - words.top - words.bottom) / 2;
      if (Math.abs(off) > 1.5) faults.add(`tile: ${px(off)} px off the middle of its title and writers`);
    }
    for (const cell of cells) {
      const middles: number[] = [];
      for (const { node, box } of partsOf(cell, () => false)) {
        const button = node.parentElement?.closest('[data-oc-contest-act]:not([data-oc-contest-act="hidden"])');
        const place = button ? button.getBoundingClientRect() : box;
        const middle = (place.top + place.bottom) / 2;
        if (!middles.some((other) => Math.abs(other - middle) < 8)) middles.push(middle);
      }
      if (middles.length > 2) faults.add(`action cell: ${String(middles.length)} lines`);
    }

    const options = [...document.querySelectorAll<HTMLElement>('.oc-contests-layout > button')].filter(seen);
    const layout = document.documentElement.dataset.ocContestsLayout;
    if (options.length) {
      const offers = options.map((option) => option.dataset.value);
      // Board has cards for the contests ahead, and large ones for a list of one to three contests.
      const cards = document.querySelector('[data-oc-contest-row="upcoming"], [data-oc-contest-short]') !== null;
      const past = document.querySelector('[data-oc-contest-row="past"]') !== null;
      const one = document.querySelectorAll('.contestList .datatable').length === 1;
      if (one && offers.includes('grid') && !past) faults.add('switch: Grid is offered without a past contest');
      if (one && offers.includes('board') && !cards) faults.add('switch: Board is offered without a card');
      if (!offers.includes(layout)) faults.add(`switch: the page draws ${String(layout)}, which is not offered`);
      const drawn = [...document.querySelectorAll('[data-oc-contest-row="upcoming"]')].filter(seen);
      if (layout === 'board' && drawn.length) faults.add('board: a contest that has not ended is a row');
    }
    const main = document.querySelector('#pageContent')?.getBoundingClientRect();
    const large = [...document.querySelectorAll('.oc-contest-large')].filter(seen);
    const isShort = document.querySelector('[data-oc-contest-short]') !== null;
    if (isShort && layout !== 'table' && !large.length) faults.add('short page: no large card');
    if (large.length && main) {
      const left = Math.min(...large.map((card) => card.getBoundingClientRect().left));
      const right = Math.max(...large.map((card) => card.getBoundingClientRect().right));
      if (left - main.left > 1.5 || main.right - right > 1.5)
        faults.add(`large cards: ${px(left - main.left)} and ${px(main.right - right)} px are left beside them`);
    }
    for (const card of large) {
      const frame = card.getBoundingClientRect();
      const primary = [...card.querySelectorAll('.oc-button--primary')].filter(seen).length;
      const waits = card.querySelector('.oc-contest-registered, .oc-contest-own, .oc-contest-deadline') !== null;
      if (primary !== 1 && !(primary === 0 && waits)) faults.add(`large card: ${String(primary)} main buttons`);
      const parts = partsOf(card, (element) => element.matches('.oc-contest-emblem, .oc-contest-face'));
      // Each line of a text by itself: one box around two lines is as wide as the longer one. A text that ends in "..."
      // is as wide as what holds it.
      const linesOf = ({ node, box }: Part): DOMRect[] => {
        const holder = node.parentElement;
        if (!(node instanceof Text) || !holder) return [box];
        const { textOverflow, overflowX } = getComputedStyle(holder);
        if (textOverflow === 'ellipsis' && overflowX !== 'visible') return [holder.getBoundingClientRect()];
        const range = document.createRange();
        range.selectNodeContents(node);
        return [...range.getClientRects()];
      };
      parts.forEach((a, index) => {
        const lines = linesOf(a);
        if (lines.some(({ right, bottom }) => right > frame.right - 12 || bottom > frame.bottom - 12))
          faults.add(`large card: ${a.name} leaves its card`);
        for (const b of parts.slice(index + 1))
          for (const line of lines)
            for (const other of linesOf(b)) {
              const [x, y] = shared(line, other);
              // The boxes of two lines of large text share their leading.
              if (x > 1 && y > 8) faults.add(`large card: ${a.name} and ${b.name} share ${px(x)} by ${px(y)} px`);
            }
      });
      for (const fact of card.querySelectorAll<HTMLElement>('.oc-contest-large__facts dd:not(:first-of-type)'))
        if (fact.offsetHeight > 1.5 * parseFloat(getComputedStyle(fact).lineHeight))
          faults.add(`large card: "${short(fact.innerText)}" takes two lines`);
      const id = card.getAttribute('data-contest') ?? '';
      // A handle has its rank colour and the star of a friend in both places.
      const writersIn = (selector: string): string =>
        [...document.querySelectorAll(selector)]
          .map(
            (link) =>
              `${link.textContent} ${link.className}${link.nextElementSibling?.localName === 'oc-friend-mark' ? ' *' : ''}`,
          )
          .join(', ');
      const inRow = writersIn(`tr[data-contestid="${id}"] [data-oc-contest-sub] a.rated-user`);
      const inCard = writersIn(`.oc-contest-large[data-contest="${id}"] .oc-contest-person a.rated-user`);
      if (inRow !== inCard) faults.add(`large card: the writers are "${inCard}", in the row "${inRow}"`);
      for (const button of card.querySelectorAll<HTMLElement>('.oc-button'))
        if (button.scrollWidth > button.clientWidth + 1) faults.add(`large card: ${button.innerText} is cut`);
    }
    for (const row of [...document.querySelectorAll('.oc-contest-after__row')].filter(seen)) {
      const frame = row.getBoundingClientRect();
      const tile = row.querySelector('.oc-contest-emblem')?.getBoundingClientRect();
      if (!tile) continue;
      const air = Math.min(tile.left - frame.left, tile.top - frame.top, frame.bottom - tile.bottom);
      if (air < 11.5 || Math.abs(tile.width - 40) > 0.5)
        faults.add(`next contests: a tile of ${px(tile.width)} px has ${px(air)} px to the edge of its row`);
    }
    const toAll = [...document.querySelectorAll<HTMLAnchorElement>('.oc-contests-all')].filter(seen);
    const given = document.querySelector('[data-oc-contests-to-all] a')?.getAttribute('href') ?? null;
    if (toAll.length !== linksToAll)
      faults.add(`all contests: ${String(toAll.length)} links and not ${String(linksToAll)}`);
    for (const link of toAll) {
      const { top, bottom, right } = link.getBoundingClientRect();
      if (top < 0 || bottom > Math.min(innerHeight, 700) || right > innerWidth)
        faults.add('all contests: not on the first screen');
      if (link.innerText.trim() !== 'All contests' || link.scrollWidth > link.clientWidth + 1)
        faults.add('all contests: its words are not whole');
      if (link.getAttribute('href') !== given)
        faults.add(`all contests: leads to ${String(link.getAttribute('href'))}`);
    }
    for (const list of isShort ? document.querySelectorAll('[data-oc-contest-short] table') : []) {
      if (!seen(list)) continue;
      [...list.querySelectorAll('tr:first-child > th')].forEach((head, at) => {
        const column = [...list.querySelectorAll(`tr[data-contestid] > td:nth-child(${String(at + 1)})`)];
        if (seen(head) && column.every((cell) => !partsOf(cell, () => false).length))
          faults.add(`table: the column "${short(head.textContent)}" is empty`);
      });
    }
    const next = document.querySelector('.oc-contest-next');
    if (next && seen(next) && !next.querySelector('.oc-contest-next__name')) faults.add('a box names no contest');
    if ([...document.querySelectorAll('.contestList .datatable table')].some((list) => seen(list)))
      for (const frame of document.querySelectorAll('.contestList .datatable:has(tr[data-contestid]) table'))
        if (seen(frame) && ![...frame.querySelectorAll('tr[data-contestid]')].some(seen))
          faults.add('a list shows its head and no contest');

    const phase = document.querySelector('#pageContent div.contest-state-phase');
    const time = document.querySelector('#pageContent div.countdown');
    const table = [...document.querySelectorAll('.oc-contest-few, #pageContent .datatable')].find(seen);
    if (phase && time && table) {
      const edge = table.getBoundingClientRect().left;
      for (const [part, size] of [
        [phase, 13],
        [time, 28],
      ] as const) {
        const [text] = partsOf(part, () => false);
        const drawn = parseFloat(getComputedStyle(part).fontSize);
        if (!text || Math.abs(text.box.left - edge) > 2)
          faults.add(
            `countdown: ${text?.name ?? 'nothing'} starts at ${px(text?.box.left ?? 0)}, the table at ${px(edge)} px`,
          );
        if (Math.abs(drawn - size) > 0.5)
          faults.add(`countdown: ${text?.name ?? ''} is ${px(drawn)} px, not ${px(size)}`);
      }
    }

    const probe = document.createElement('span');
    probe.style.font = 'var(--oc-text-caption)';
    document.body.append(probe);
    const smallest = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    for (const area of document.querySelectorAll('#pageContent, #sidebar'))
      for (const { name, node } of partsOf(area, (element) =>
        element.matches('.MathJax, .MathJax_Display, .MJX_Assistive_MathML'),
      )) {
        const holder = node.parentElement;
        if (!(node instanceof Text) || !holder) continue;
        const size = parseFloat(getComputedStyle(holder).fontSize);
        if (size < smallest - 0.05)
          faults.add(
            `text ${name} in ${holder.localName}.${holder.className}: ${px(size)} px, the smallest token is ${px(smallest)}`,
          );
      }
    return { faults: [...faults], heads: heads.length, actionCells: cells.length };
  }, wantedLinksToAll);

let heads = 0;
let actionCells = 0;
const found: string[] = [];

/** `linksToAll`: how many "All contests" links the page must have. Only a page without the full list has one. */
async function judgeAt(page: Page, name: string, width: number, picture: boolean, linksToAll = 0): Promise<void> {
  await page.setViewportSize({ width, height: 1000 });
  await page.waitForTimeout(350);
  const result = await judge(page, linksToAll);
  heads += result.heads;
  actionCells += result.actionCells;
  found.push(...result.faults.map((fault) => `${name} ${String(width)}: ${fault}`));
  if (picture && options.out)
    await screenshot(page, join(options.out, `${name.replaceAll(/[^\w-]+/g, '-')}-${String(width)}.png`), {
      full: false,
    });
}

async function judgePages(context: BrowserContext, theme: string): Promise<void> {
  const index = JSON.parse(readFileSync(join(LAB_DIR, 'fixtures', 'index.json'), 'utf8')) as {
    vars?: Record<string, string>;
  };
  for (const lab of selectLabPages(options.pages?.split(','))) {
    const { page } = await openLabPage(context, resolvePagePath(lab, index.vars ?? {}), theme);
    for (const width of WIDTHS) await judgeAt(page, `${theme} ${lab.id}`, width, false);
    await page.close();
  }
}

async function judgeContests(context: BrowserContext, theme: string, saved: string): Promise<void> {
  const lists = [
    { name: 'contests', path: '/contests', html: null },
    ...Object.entries(CONTEST_CHOICES).map(([name, ids]) => ({
      name: `chosen-${name}`,
      path: chosenContestsPath(ids),
      html: withChosenContests(saved, ids, name === 'upcoming'),
    })),
    ...Object.entries(ROUND_PAGES).map(([name, round]) => ({
      name,
      path: roundPath(round),
      html: withRunningRound(saved, round),
    })),
  ];
  const wanted = options.lists?.split(',');
  for (const { name, path, html } of lists.filter((list) => !wanted || wanted.includes(list.name)))
    for (const layout of LAYOUTS) {
      const linksToAll = name === 'contests' ? 0 : 1;
      const { page } = await openLabPage(context, `${path}#oc-contests=${layout}`, theme, async (blank) => {
        // The service worker of Codeforces answers from the second load on, and a page route never sees what it fetches.
        const session = await context.newCDPSession(blank);
        await session.send('Network.enable');
        await session.send('Network.setBypassServiceWorker', { bypass: true });
        if (html)
          await blank.route(
            (url) => url.pathname === path,
            (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
          );
        // Codeforces goes to the standings when the round ends. An answer without a page keeps this one, and it is judged.
        await blank.route(
          (url) => /^\/contest\/\d+\/standings$/.test(url.pathname),
          (route) => route.fulfill({ status: 204 }),
        );
      });
      if (!(await page.locator('tr[data-oc-contest-row]').count())) throw new Error(`${path} shows no contest`);
      for (const width of CONTEST_WIDTHS) await judgeAt(page, `${theme} ${name} ${layout}`, width, true, linksToAll);
      if (LAYOUTS_WITH_SEARCH.includes(layout)) {
        await page.evaluate(() => {
          for (const tool of document.querySelectorAll<HTMLElement>(
            '.contestList .datatable .closed, .oc-table-search__toggle',
          ))
            if (tool.checkVisibility()) tool.click();
        });
        await page.waitForTimeout(600);
        for (const width of [1440, 360])
          await judgeAt(page, `${theme} ${name} ${layout} search open`, width, true, linksToAll);
      }
      await page.close();
    }
}

await ensureMirror();
if (options.out) mkdirSync(options.out, { recursive: true });
const saved = await (await fetch(new URL('/contests', labOrigin()))).text();
await Promise.all(
  options.themes.split(',').flatMap((theme) =>
    [...(options['contests-only'] ? [] : [judgePages]), ...(options.pages ? [] : [judgeContests])].map(async (work) => {
      const lab = await launchLab({ build, viewport: { width: 1440, height: 1000 }, scale: 1, keepProfile: false });
      await lab.context.addInitScript('globalThis.__name = (f) => f');
      try {
        await work(lab.context, theme, saved);
      } finally {
        await lab.close();
      }
    }),
  ),
);
for (const fault of found) console.error(fault);
if (!heads) throw new Error('no table head was seen, so nothing was judged');
console.log(JSON.stringify({ ok: found.length === 0, heads, actionCells, faults: found.length }));
process.exit(found.length === 0 ? 0 : 1);
