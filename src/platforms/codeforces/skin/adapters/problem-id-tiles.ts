import { problemTileParts, type ProblemTileState } from '@/platforms/codeforces/components/problem-tile/problem-tile';
import { drawsProblemTiles, onProblemIdFormChanged, splitProblemId } from '@/platforms/codeforces/problem-id';

import type { SkinAdapter } from './adapter';

/** On a table that holds an ID without a letter: every row of it stays plain, so one table never mixes two forms. */
const PLAIN_TABLE_ATTRIBUTE = 'data-oc-plain-ids';

/** On a table of IDs without a contest number, which is the list of one contest. */
const LETTER_TABLE_ATTRIBUTE = 'data-oc-letter-ids';

/**
 * The cell after an ID: once the parser has added it, the ID before it is complete, whatever the page's chunks are. A
 * person can make the ID the last cell of a row, but not before the page is parsed.
 */
const CELL_AFTER_ID = 'table.problems td.id + td';
const LAST_ID = 'table.problems td.id:last-child';

const STATE_WORDS: Readonly<Partial<Record<ProblemTileState, string>>> = {
  solved: 'solved',
  tried: 'tried, not solved',
};

/** What Codeforces wrote in each ID link that holds a tile now. */
const nativeContents = new WeakMap<HTMLElement, readonly ChildNode[]>();
let followsForm = false;

function drawPlain(table: Element): void {
  for (const link of table.querySelectorAll<HTMLElement>('td.id > a')) {
    const native = nativeContents.get(link);
    if (!native) continue;
    link.replaceChildren(...native);
    link.removeAttribute('aria-label');
    nativeContents.delete(link);
  }
  table.removeAttribute(LETTER_TABLE_ATTRIBUTE);
}

function drawTile(cell: Element | null): void {
  const table = cell?.closest('table');
  if (!cell || !table || table.hasAttribute(PLAIN_TABLE_ATTRIBUTE)) return;
  const link = cell.querySelector<HTMLElement>(':scope > a');
  if (link && nativeContents.has(link)) return;
  const id = link?.textContent.trim() ?? '';
  const parts = splitProblemId(id);
  if (!link || !parts) {
    table.setAttribute(PLAIN_TABLE_ATTRIBUTE, '');
    drawPlain(table);
    return;
  }
  if (!parts.number) table.setAttribute(LETTER_TABLE_ATTRIBUTE, '');
  const row = cell.closest('tr');
  const state = row?.classList.contains('accepted-problem')
    ? 'solved'
    : row?.classList.contains('rejected-problem')
      ? 'tried'
      : 'untried';
  nativeContents.set(link, [...link.childNodes]);
  link.replaceChildren(...problemTileParts(parts, state));
  link.setAttribute('aria-label', [id, STATE_WORDS[state]].filter(Boolean).join(', '));
}

/** Draws the tile of an ID link again after the state of its row changed. A plain ID stays plain. */
export function redrawProblemTile(link: HTMLElement): void {
  const native = nativeContents.get(link);
  if (!native) return;
  link.replaceChildren(...native);
  nativeContents.delete(link);
  drawTile(link.closest('td'));
}

function redrawTables(): void {
  for (const table of document.querySelectorAll('table.problems')) {
    if (drawsProblemTiles()) for (const cell of table.querySelectorAll('td.id')) drawTile(cell);
    else {
      drawPlain(table);
      table.removeAttribute(PLAIN_TABLE_ATTRIBUTE);
    }
  }
}

/**
 * The letter of a problem's ID becomes a tile that also shows the solve state, with the contest number after it (D179).
 * Each row is drawn as it is parsed, so no plain ID is painted first. With the setting on Plain, and in Classic, the
 * cell holds exactly what Codeforces wrote.
 */
export const problemIdTiles: SkinAdapter = {
  name: 'problem-id-tiles',
  selector: `${CELL_AFTER_ID}, ${LAST_ID}`,
  reason: 'The contest number and the letter of an ID are one text, and a stylesheet cannot style a part of a text.',
  looks: 'skinned',
  adapt(cell) {
    if (!followsForm) {
      followsForm = true;
      onProblemIdFormChanged(redrawTables);
    }
    if (!drawsProblemTiles()) return;
    if (!cell.matches(LAST_ID)) drawTile(cell.previousElementSibling);
    // An ID with nothing beside it is one whose row the parser still fills.
    else if (cell.previousElementSibling || document.readyState !== 'loading') drawTile(cell);
  },
  revert(cell) {
    const table = cell.closest('table');
    if (!table) return;
    drawPlain(table);
    table.removeAttribute(PLAIN_TABLE_ATTRIBUTE);
  },
};
