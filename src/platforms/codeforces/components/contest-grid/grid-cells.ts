import { el } from '@/core/dom/create-element';
import { type SolvedCount, solvedCountText } from '@/platforms/codeforces/my-contests';
import { MARK_WORDS } from '@/platforms/codeforces/ui/problem-mark';
import { ratingDisplayOf, ratingLevelIndex, ratingLevelName } from '@/platforms/codeforces/ui/rating-level';
import type { Settings } from '@/settings/settings';

import { type GridCell, type GridRow, isSolved, joinedParts, stateOfMore, TRACKS } from './model';

export type RatingSettings = Pick<Settings, 'ratingDisplay' | 'revealAfterSolve'>;

const cellOfElement = new WeakMap<Element, GridCell>();
const moreOfElement = new WeakMap<Element, readonly GridCell[]>();

export const gridCellOf = (element: Element): GridCell | undefined => cellOfElement.get(element);
export const moreCellsOf = (element: Element): readonly GridCell[] | undefined => moreOfElement.get(element);

/** What a cell may say about its rating: the number, the level in words, or nothing. */
export function ratingWords(
  { problem, state }: Pick<GridCell, 'problem' | 'state'>,
  settings: RatingSettings,
): { readonly number: string | null; readonly level: string | null } {
  const mode = ratingDisplayOf(settings, state === 'in' || state === 'later');
  return {
    number: problem.rating && mode === 'shown' ? String(problem.rating) : null,
    level: problem.rating && mode === 'color' ? ratingLevelName(problem.rating) : null,
  };
}

/**
 * The state of a cell in words; none while the submissions are not known. A solve in a run says which kind it was, one
 * in a twin round which round, and one by a team or by a writer of the contest says so.
 */
export function stateWords(cell: GridCell): string {
  const { state, did, solvedInTwin } = cell;
  if (state === null) return '';
  if (state === 'later' && solvedInTwin) return `Solved in ${solvedInTwin}`;
  if (state === 'later' && did?.asWriter) return 'Solved as writer or tester';
  const words =
    state === 'in' && did?.solvedInRun === 'virtual'
      ? 'Solved in a virtual contest'
      : state === 'in' && did?.solvedInRun === 'unofficial'
        ? 'Solved out of competition'
        : MARK_WORDS[state];
  return isSolved(cell) && did?.withTeam ? `${words} with your team` : words;
}

type CellAttributes = Readonly<Record<'data-state' | 'data-n' | 'data-level' | 'aria-label', string | null>>;

/**
 * The attributes a rating mode and a state change. The number and the level stand in the page only when the mode of
 * this very cell shows them, so nothing in the page gives away a hidden rating.
 */
export function cellAttributes(cell: GridCell, isPart: boolean, settings: RatingSettings): CellAttributes {
  const { problem } = cell;
  const { number, level } = ratingWords(cell, settings);
  const words = [problem.index, problem.name, stateWords(cell).toLowerCase(), number && `rated ${number}`, level];
  return {
    'data-state': cell.state,
    'data-n': isPart ? null : number,
    'data-level': level && String(ratingLevelIndex(problem.rating)),
    'aria-label': words.filter(Boolean).join(', '),
  };
}

function drawCell(cell: GridCell, isPart: boolean, column: number, settings: RatingSettings): HTMLElement {
  const link = el('a', {
    class: 'oc-mark oc-contest-grid__cell',
    role: 'gridcell',
    tabindex: -1,
    href: `/contest/${String(cell.contestId)}/problem/${cell.problem.index}`,
    'data-track': isPart ? null : column,
    ...cellAttributes(cell, isPart, settings),
  });
  cellOfElement.set(link, cell);
  return link;
}

const partWords = (cells: readonly GridCell[]): string =>
  cells.map((cell) => `${cell.problem.index} ${stateWords(cell).toLowerCase()}`.trim()).join(', ');

/** The parts of a split problem as one cell, for a phone: half of a cell there is too small to tap. */
function drawJoined(parts: readonly GridCell[]): HTMLElement {
  const { state, share } = joinedParts(parts);
  const link = el(
    'a',
    {
      class: 'oc-mark oc-contest-grid__cell oc-contest-grid__joined',
      role: 'gridcell',
      tabindex: -1,
      href: `/contest/${String(parts[0]?.contestId)}`,
      'data-state': state,
      'data-share': share,
      'aria-label': partWords(parts),
    },
    share && el('span', { class: 'oc-contest-grid__share' }, share),
  );
  moreOfElement.set(link, parts);
  return link;
}

/** Brings a cell that stands for several problems up to date and keeps the element, which can have the focus. */
function patchGroup(link: Element | null, fresh: HTMLElement): void {
  if (!link) return;
  moreOfElement.set(link, moreOfElement.get(fresh) ?? []);
  for (const name of ['data-state', 'data-share', 'aria-label']) {
    const value = fresh.getAttribute(name);
    if (value === null) link.removeAttribute(name);
    else if (link.getAttribute(name) !== value) link.setAttribute(name, value);
  }
  if (link.textContent !== fresh.textContent) link.replaceChildren(...fresh.childNodes);
}

function drawMore(row: GridRow): HTMLElement {
  const link = el(
    'a',
    {
      class: 'oc-mark oc-contest-grid__cell oc-contest-grid__more',
      role: 'gridcell',
      tabindex: -1,
      href: `/contest/${String(row.id)}`,
      'data-track': TRACKS.length,
      'data-state': stateOfMore(row.more),
      'aria-label': `${String(row.more.length)} more problems: ${partWords(row.more)}`,
    },
    `+${String(row.more.length)}`,
  );
  moreOfElement.set(link, row.more);
  return link;
}

/** The parts of a strip that decide which elements it has; states and ratings only change attributes. */
const structureOf = ({ list, tracks, more }: GridRow): string =>
  [
    list,
    ...tracks.map(({ column, cells }) => `${String(column)}:${cells.map(({ key }) => key).join()}`),
    more.length,
  ].join('|');

function drawTracks(row: GridRow, settings: RatingSettings): HTMLElement[] {
  if (row.list === 'none') return [el('span', { class: 'oc-contest-grid__no-list' }, 'Not in the problem set')];
  const cells = row.tracks.map(({ column, cells: own }) => {
    const [only] = own;
    return own.length === 1 && only
      ? drawCell(only, false, column, settings)
      : el('span', { class: 'oc-contest-grid__split', role: 'none', 'data-track': column, 'data-parts': own.length }, [
          ...own.map((cell) => drawCell(cell, true, column, settings)),
          drawJoined(own),
        ]);
  });
  if (row.more.length) cells.push(drawMore(row));
  const next = Math.max(0, ...row.tracks.map(({ column }) => column)) + 1;
  if (row.list === 'waiting' && next <= TRACKS.length && !row.more.length)
    cells.push(el('span', { class: 'oc-contest-grid__wait', 'data-track': next, 'aria-hidden': 'true' }));
  return cells;
}

/** Brings the strip of a row up to date. Only a list that changed draws elements; the rest changes attributes. */
export function patchTracks(strip: HTMLElement, row: GridRow, settings: RatingSettings): void {
  const structure = structureOf(row);
  strip.dataset.list = row.list;
  if (strip.dataset.structure === structure) {
    const cells = new Map(row.cells.map((cell) => [cell.key, cell]));
    for (const link of strip.querySelectorAll('.oc-contest-grid__cell')) {
      const cell = cells.get(cellOfElement.get(link)?.key ?? '');
      if (!cell) continue;
      cellOfElement.set(link, cell);
      const isPart = !link.hasAttribute('data-track');
      for (const [name, value] of Object.entries(cellAttributes(cell, isPart, settings))) {
        if (link.getAttribute(name) === value) continue;
        if (value === null) link.removeAttribute(name);
        else link.setAttribute(name, value);
      }
    }
    if (row.more.length) patchGroup(strip.querySelector('.oc-contest-grid__more'), drawMore(row));
    for (const { column, cells: parts } of row.tracks)
      if (parts.length > 1)
        patchGroup(
          strip.querySelector(`[data-track='${String(column)}'] > .oc-contest-grid__joined`),
          drawJoined(parts),
        );
    return;
  }
  const focused = strip.contains(document.activeElement) ? document.activeElement : null;
  const focusedKey = focused && cellOfElement.get(focused)?.key;
  strip.dataset.structure = structure;
  strip.replaceChildren(...drawTracks(row, settings));
  if (!focusedKey) return;
  for (const link of strip.querySelectorAll<HTMLElement>('.oc-contest-grid__cell'))
    if (cellOfElement.get(link)?.key === focusedKey) link.focus({ preventScroll: true });
}

const percent = (part: number, whole: number): string => `${String((part / whole) * 100)}%`;

/**
 * The count at the end of a row. Where Codeforces wrote its own count into the contest's row, that one shows, so the
 * grid and the other layouts say the same. Without a complete list and without that count it says nothing. A contest
 * the user never opened, and every contest while the submissions are not known, says only how many problems it has.
 */
export function drawSummary(
  sum: HTMLElement,
  row: GridRow,
  { isSignedIn, pageCount }: { readonly isSignedIn: boolean; readonly pageCount: SolvedCount | null },
): void {
  const total = pageCount?.total ?? (row.list === 'complete' ? row.cells.length : null);
  const solved = pageCount?.solved ?? row.solved;
  const isOpened =
    isSignedIn && row.isKnown && (row.tookPart || solved > 0 || row.cells.some(({ state }) => state !== 'untried'));
  if (total === null) {
    sum.replaceChildren(isOpened && row.list !== 'none' ? el('i') : '');
    sum.removeAttribute('data-count');
    sum.setAttribute('aria-label', row.list === 'none' ? 'No problem list' : 'Problem list not complete');
    return;
  }
  if (!isOpened) {
    sum.replaceChildren(String(total));
    sum.removeAttribute('data-count');
    sum.setAttribute('aria-label', `${String(total)} problems`);
    return;
  }
  sum.dataset.count = solved === total && !row.wrote ? 'all' : 'some';
  sum.setAttribute('aria-label', `${String(solved)} of ${String(total)} solved`);
  const inContest = Math.min(row.solvedInContest, solved);
  sum.replaceChildren(
    solvedCountText({ solved, total }),
    el('i', null, [
      el('u', { style: { width: percent(inContest, total) } }),
      el('u', { style: { width: percent(solved - inContest, total) } }),
    ]),
  );
}

/**
 * A cell of the legend, drawn as the cells of the current rating mode are. The first three show their mark also where
 * rated problems show a number: new problems have no rating yet, so both kinds stand in one grid.
 */
export function legendCell(state: GridCell['state'], settings: RatingSettings): HTMLElement {
  const sample = { problem: { index: '', name: '', rating: 1400 }, state };
  const { number, level } = ratingWords(sample, settings);
  return el('i', {
    class: 'oc-mark oc-contest-grid__cell',
    'data-state': state,
    'data-n': state === 'untried' ? number : null,
    'data-level': level && ratingLevelIndex(sample.problem.rating),
  });
}
