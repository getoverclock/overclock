/**
 * Checks the cards of Board on the full Contests page (D252), for the saved list and for lists of 4 to 12 contests in
 * every state, at 390, 1024, 1440 and 1672 px. The cards fill their rectangle: no hole, no card over another. No words are
 * cut or stand on other words, and words and emblems keep 12 px of air. The cards read from left to right and down in the
 * order of the Tab key, the first is the lead, and no contest shows twice. The saved list is at most 420 px high at
 * 1440 px. "Show N more" adds cards and puts the focus on the first new one; the search of the list closes the gaps.
 * The photos of the writers, with their ring, keep 8 px from a badge over them. Nothing moves after the first frame. Then the colours: the words of a lead of every kind in every theme.
 *
 * pnpm exec tsx tools/lab/checks/contest-board.mts <lab build> [--part shapes|themes] [--out <folder for pictures>]
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { BrowserContext, Page } from 'playwright';

import { themesOfKind } from '../../../src/themes/themes';
import { ensureMirror, launchLab, openLabPage } from '../browser';
import { BOARD_CONTESTS, boardId, withBoardContests } from '../derived-board';
import { labOrigin } from '../paths';

const WIDTHS = [1440, 1672, 1024, 390];
const HEIGHT_LIMIT = 420;
const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { part: { type: 'string', default: 'all' }, out: { type: 'string' } },
});
if (!['all', 'shapes', 'themes'].includes(options.part)) throw new Error('--part is shapes or themes');
const [build] = positionals;
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');
const { out } = options;
if (out) mkdirSync(out, { recursive: true });
const faults: string[] = [];
let judged = 0;
let badgesSeen = 0;

async function open(context: BrowserContext, theme: string, change = (html: string): string => html): Promise<Page> {
  const { page } = await openLabPage(context, '/contests#oc-contests=board', theme, async (tab) => {
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.addInitScript(() => {
      const shifts: string[] = [];
      Object.assign(globalThis, { ocShifts: shifts });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & {
          sources: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[];
        })[])
          for (const { node, previousRect, currentRect } of entry.sources) {
            const part = node instanceof Element ? node : node?.parentElement;
            if (part?.closest('.contestList') && Math.abs(previousRect.top - currentRect.top) > 1)
              shifts.push(
                `${part.className || part.tagName} from ${String(previousRect.top)} to ${String(currentRect.top)}`,
              );
          }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await tab.route(
      (url) => url.origin === labOrigin() && url.pathname === '/contests',
      async (route) => {
        if (route.request().resourceType() !== 'document') return route.fallback();
        const answer = await route.fetch();
        return route.fulfill({ response: answer, body: change(await answer.text()) });
      },
    );
  });
  return page;
}

interface Look {
  readonly found: readonly string[];
  readonly ids: readonly string[];
  readonly height: number;
  /** Leads with a badge right over the photos of the writers. */
  readonly badges: number;
}

/** As text, because tsx adds a helper to a named function that the page does not have. */
const LOOK = `(() => {
  const AIR = 12;
  const BADGE_GAP = 8;
  let badges = 0;
  const found = [];
  const seen = (part) => part.checkVisibility({ visibilityProperty: true }) && part.getBoundingClientRect().width > 0;
  const px = (value) => String(Math.round(value * 10) / 10);
  const board = document.querySelector('.oc-contest-mosaic');
  if (!board || !seen(board)) return { found: ['no cards'], ids: [], height: 0, badges };
  if (document.querySelector('.oc-contest-next')?.checkVisibility()) found.push('the line of the next contest stands over the cards');
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push('the page scrolls sideways');
  const area = board.getBoundingClientRect();
  const cards = [...board.children].filter(seen);
  const boxes = cards.map((card) => card.getBoundingClientRect());
  const gap = parseFloat(getComputedStyle(board).columnGap);
  const near = gap / 2 + 1;
  const holes = [];
  for (let y = area.top + 1; y < area.bottom; y += 6)
    for (let x = area.left + 1; x < area.right; x += 6)
      if (!boxes.some((box) => x > box.left - near && x < box.right + near && y > box.top - near && y < box.bottom + near)) holes.push([x, y]);
  if (boxes.some((box) => box.left < area.left - 1 || box.right > area.right + 1 || box.bottom > area.bottom + 1)) found.push('a card is wider than the list');
  if (holes.length) found.push('a hole at ' + holes[0].map((at, i) => px(at - (i ? area.top : area.left))).join(', '));
  boxes.forEach((box, at) => {
    const next = boxes[at + 1];
    if (next && !(next.top >= box.top - 1 && (next.left > box.left || next.top > box.top + 1))) found.push('card ' + (at + 2) + ' stands before card ' + (at + 1));
    for (const other of boxes.slice(at + 1))
      if (Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 && Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1) found.push('two cards overlap');
  });
  if (!cards[0].hasAttribute('data-lead') || board.querySelectorAll('[data-lead]').length !== 1) found.push('the first card is not the only lead');
  for (const card of cards) {
    const name = card.getAttribute('aria-label').slice(0, 34);
    const box = card.getBoundingClientRect();
    const emblem = card.querySelector('.oc-contest-emblem');
    const plate = emblem.getBoundingClientRect();
    const art = emblem.querySelector('svg').getBoundingClientRect();
    // The marks stand between 12.5 and 35.5 of the 48 units; the arcs around a numeral may run over the edge.
    const mark = { left: art.left + (art.width * 12.5) / 48, right: art.left + (art.width * 35.5) / 48, top: art.top + (art.height * 12.5) / 48, bottom: art.top + (art.height * 35.5) / 48 };
    const isWhole = card.dataset.emblem === 'div12' && card.hasAttribute('data-lead');
    const air = isWhole ? Math.min(box.right - plate.right, plate.top - box.top, box.bottom - plate.bottom) : Math.min(mark.left - Math.max(plate.left, box.left), Math.min(plate.right, box.right) - mark.right, mark.top - Math.max(plate.top, box.top), Math.min(plate.bottom, box.bottom) - mark.bottom);
    if (air < AIR) found.push(name + ': the emblem has ' + px(air) + ' px of air');
    const words = [];
    const walker = document.createTreeWalker(card.querySelector('.oc-contest-tile__body'), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      if (!node.data.trim() || !seen(parent) || parent.closest('svg')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      // The letters are lower than their line.
      const size = parseFloat(getComputedStyle(parent).fontSize);
      for (const rect of range.getClientRects()) {
        const cut = Math.max(0, (rect.height - size) / 2);
        words.push({ text: node.data.trim().slice(0, 24), left: rect.left, right: rect.right, top: rect.top + cut, bottom: rect.bottom - cut });
      }
      if (parent.scrollWidth > parent.clientWidth + 1 && getComputedStyle(parent).overflowX !== 'visible') found.push(name + ': "' + node.data.trim().slice(0, 24) + '" is cut');
    }
    for (const word of words) {
      const room = Math.min(word.left - box.left, box.right - word.right, word.top - box.top, box.bottom - word.bottom);
      if (room < AIR - 1.5) found.push(name + ': "' + word.text + '" has ' + px(room) + ' px to the edge');
      const across = Math.max(mark.left - word.right, word.left - mark.right);
      const down = Math.max(mark.top - word.bottom, word.top - mark.bottom);
      if (Math.max(across, down) < AIR) found.push(name + ': "' + word.text + '" stands ' + px(Math.max(across, down)) + ' px from the emblem');
    }
    words.forEach((word, at) => {
      for (const other of words.slice(at + 1))
        if (Math.min(word.right, other.right) - Math.max(word.left, other.left) > 1 && Math.min(word.bottom, other.bottom) - Math.max(word.top, other.top) > 1) found.push(name + ': "' + word.text + '" stands on "' + other.text + '"');
    });
  }
  for (const line of board.querySelectorAll('[data-lead] .oc-contest-writers')) {
    const over = line.previousElementSibling;
    const face = line.querySelector('.oc-contest-face');
    if (!face || !seen(face) || !over?.matches('.oc-contest-tile__rated, .oc-contest-chips') || !seen(over)) continue;
    badges++;
    // The computed shadow is "color 0px 0px 0px 1.5px": the last length is the ring.
    const shadow = getComputedStyle(face).boxShadow;
    const ring = shadow.includes('inset') ? 0 : parseFloat(shadow.match(/([\\d.]+)px$/)?.[1] ?? '0');
    const free = face.getBoundingClientRect().top - ring - over.getBoundingClientRect().bottom;
    if (free < BADGE_GAP - 0.5) found.push('the photo of the writer stands ' + px(free) + ' px from the badge');
  }
  const more = document.querySelector('.oc-contest-show-more');
  const end = more && seen(more) ? more.getBoundingClientRect().bottom : area.bottom;
  return { found, ids: cards.map((card) => card.dataset.contest), height: Math.round(end - area.top), badges };
})()`;

async function lookAt(page: Page, width: number): Promise<Look> {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate('new Promise((done) => setTimeout(() => requestAnimationFrame(() => done()), 150))');
  const look = await page.evaluate<Look>(LOOK);
  badgesSeen += look.badges;
  return look;
}

function report(where: string, found: readonly string[]): void {
  judged++;
  for (const fault of found) faults.push(`${where}: ${fault}`);
}

async function judgeWidths(page: Page, where: string, expected?: readonly string[]): Promise<void> {
  for (const width of WIDTHS) {
    const { found, ids } = await lookAt(page, width);
    const all = [...found];
    if (new Set(ids).size !== ids.length) all.push('a contest shows twice');
    if (expected && ids.toSorted().join() !== expected.toSorted().join()) all.push(`shows ${ids.join()}`);
    report(`${where}, ${String(width)} px`, all);
    if (out) await page.locator('.oc-contest-mosaic').screenshot({ path: join(out, `${where}-${String(width)}.png`) });
  }
}

/** The hints in the empty fields of the filter bar that do not fit. As text, because tsx adds a helper to functions. */
const HINTS = `(() => {
  const fields = [...document.querySelectorAll('.oc-filter-bar__control input[placeholder]')].filter((field) => field.checkVisibility());
  if (!fields.length) return ['the filter bar has no field with a hint'];
  const pen = document.createElement('canvas').getContext('2d');
  return fields.flatMap((field) => {
    const style = getComputedStyle(field);
    pen.font = style.font;
    // The clientWidth of a text field leaves its padding out already.
    const room = field.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const width = pen.measureText(field.placeholder).width;
    return width > room ? ['the hint "' + field.placeholder + '" is ' + width.toFixed(0) + ' px wide and has ' + room.toFixed(0) + ' px'] : [];
  });
})()`;

async function judgeSaved(context: BrowserContext): Promise<void> {
  // The first page stores the user's rating, as an earlier visit does; without it the soonest contest leads.
  for (const visit of ['first visit', 'later visit']) {
    const page = await open(context, 'overclock-dark');
    const shifts = await page.evaluate('globalThis.ocShifts');
    report(`${visit}, the first second`, shifts as string[]);
    await judgeWidths(page, visit);
    const { height } = await lookAt(page, 1440);
    report(`${visit}, height`, height > HEIGHT_LIMIT ? [`${String(height)} px high`] : []);
    await page.waitForTimeout(500);
    await page.close();
  }
  const page = await open(context, 'overclock-dark');
  const before = await lookAt(page, 1440);
  for (const width of [1366, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    report(`hints of the filter bar, ${String(width)} px`, await page.evaluate<string[]>(HINTS));
  }
  await page.locator('.oc-contest-show-more').click();
  const after = await lookAt(page, 1440);
  const focus = await page.evaluate(
    () => document.activeElement?.closest<HTMLElement>('.oc-contest-tile')?.dataset.contest ?? 'nothing',
  );
  const added = after.ids.filter((id) => !before.ids.includes(id));
  report('Show more', [
    ...after.found,
    ...(added.length ? [] : ['adds no card']),
    ...(focus === added[0] ? [] : [`the focus is on ${focus}, not on ${String(added[0])}`]),
  ]);
  const search = page.locator('.datatable:has(.oc-contest-mosaic) .filter input');
  await page.evaluate(() => {
    document
      .querySelector<HTMLElement>('.datatable:has(.oc-contest-mosaic) .filter')
      ?.style.setProperty('display', 'block');
  });
  for (const [words, least] of [
    ['1142', 3],
    ['Div. 2', 3],
    ['Good Bye', 1],
  ] as const) {
    await search.fill(words);
    await search.press('End');
    await page.waitForTimeout(300);
    const look = await lookAt(page, 1440);
    const wrong = look.ids.length < least || look.ids.length >= after.ids.length;
    report(`search "${words}"`, [...look.found, ...(wrong ? [`shows ${String(look.ids.length)} cards`] : [])]);
  }
  await page.close();
}

async function judgeCounts(context: BrowserContext): Promise<void> {
  const all = BOARD_CONTESTS.map((_, index) => index);
  const cases: [string, number[]][] = [];
  // From the end the lists have only contests ahead, from the start every state; more than six fold.
  for (let count = 4; count <= all.length; count++) {
    cases.push([`first ${String(count)}`, all.slice(0, count)]);
    if (count < all.length) cases.push([`last ${String(count)}`, all.slice(-count)]);
  }
  for (const [name, indexes] of cases) {
    const page = await open(context, 'overclock-light', (html) => withBoardContests(html, indexes));
    const more = page.locator('.oc-contest-show-more');
    if (await more.isVisible()) await more.click();
    await judgeWidths(page, name, indexes.map(boardId));
    await page.close();
  }
}

/** The words of each lead on its colour, and the name on a small card. The picture part of a card has no words. */
const CONTRAST = `(() => {
  const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const over = (...layers) => {
    canvas.clearRect(0, 0, 1, 1);
    for (const color of layers) { canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); }
    return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const page = getComputedStyle(document.body).backgroundColor;
  const found = [];
  for (const card of document.querySelectorAll('.oc-contest-tile')) {
    const under = [page, getComputedStyle(card).backgroundColor];
    for (const part of card.querySelectorAll('.oc-contest-tile__name > a, .oc-contest-tile__time, .oc-contest-tile__time > small, .oc-contest-tile__meta > span, .oc-contest-division, .oc-contest-tile__say, .oc-contest-tile__state, .oc-contest-handles > a, .oc-contest-chip, .oc-contest-own, .oc-contest-deadline, .oc-button, .oc-contest-registered')) {
      if (!part.checkVisibility()) continue;
      const style = getComputedStyle(part);
      const ground = part.matches('.oc-button, .oc-contest-chip') ? [...under, style.backgroundColor] : under;
      const value = ratio(over(...ground, style.color), over(...ground));
      const least = parseFloat(style.fontSize) >= 24 ? 3 : 4.5;
      if (value < least - 0.05) found.push((card.dataset.lead === undefined ? 'card ' : 'lead ') + card.dataset.emblem + ': ' + (part.className || 'name') + ' has a contrast of ' + value.toFixed(2));
    }
  }
  return [...new Set(found)];
})()`;

async function judgeThemes(context: BrowserContext): Promise<void> {
  const ids = [...themesOfKind('dark'), ...themesOfKind('light')].map(({ id }) => id);
  for (const theme of ids) {
    const page = await open(context, theme, (html) => withBoardContests(html, [2, 5, 6, 8]));
    report(`colours, ${theme}`, await page.evaluate<string[]>(CONTRAST));
    // Every kind as the lead: the card takes its colours from these two attributes.
    for (const kind of ['div1', 'div2', 'div3', 'div4', 'edu', 'global', 'icpc']) {
      await page.evaluate((emblem) => {
        const card = document.querySelector<HTMLElement>('.oc-contest-tile[data-lead]');
        if (!card) return;
        card.dataset.emblem = emblem;
        card.toggleAttribute('data-neutral', emblem === 'icpc');
      }, kind);
      // A button changes its colour over a moment.
      await page.waitForTimeout(300);
      report(`colours of ${kind}, ${theme}`, await page.evaluate<string[]>(CONTRAST));
    }
    if (out) await page.locator('.oc-contest-mosaic').screenshot({ path: join(out, `theme-${theme}.png`) });
    await page.close();
  }
}

await ensureMirror();
const run = async (part: (context: BrowserContext) => Promise<void>): Promise<void> => {
  const lab = await launchLab({
    build,
    viewport: { width: 1440, height: 900 },
    scale: 1,
    keepProfile: false,
    userSettings: false,
    pageScrollbars: true,
  });
  try {
    await part(lab.context);
  } finally {
    await lab.close();
  }
};
if (options.part !== 'themes') {
  await run(judgeSaved);
  await run(judgeCounts);
  if (!badgesSeen) faults.push('no lead had a badge over its writers, so their gap was not judged');
}
if (options.part !== 'shapes') await run(judgeThemes);

for (const fault of faults) console.log(fault);
console.log(JSON.stringify({ ok: faults.length === 0, build, judged, faults: faults.length }));
if (faults.length) process.exitCode = 1;
