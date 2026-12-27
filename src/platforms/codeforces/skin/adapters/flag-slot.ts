import { el } from '@/core/dom/create-element';

import type { SkinAdapter } from './adapter';

const FLAG = 'img.standings-flag';
const markedRows = new WeakMap<HTMLTableElement, number>();

const STAR_ATTRIBUTE = 'data-oc-star-mark';

const NO_COUNTRY_ATTRIBUTE = 'data-oc-no-country';

/** Puts the mark for "no country" where the flag of the handle in `cell` would stand, and takes it out beside a flag. */
export function fillFlagSlot(cell: HTMLElement): void {
  const isEmpty = !cell.querySelector(FLAG) && cell.querySelector('a[href*="/profile/"]') !== null;
  const mark = cell.querySelector(`:scope > [${NO_COUNTRY_ATTRIBUTE}]`);
  if (!isEmpty) mark?.remove();
  else if (!mark)
    cell.prepend(
      el('span', { [NO_COUNTRY_ATTRIBUTE]: '', role: 'img', 'aria-label': 'No country set', title: 'No country set' }),
    );
}

export function clearFlagSlots(root: ParentNode): void {
  for (const mark of root.querySelectorAll(`[${NO_COUNTRY_ATTRIBUTE}]`)) mark.remove();
}

/** Codeforces writes the star before an unofficial handle in a `<small>` in some rows and as bare text in others. */
function wrapBareStar(cell: HTMLElement): void {
  const text = cell.querySelector(':scope > a[href*="/profile/"]')?.previousSibling;
  if (text?.nodeType !== Node.TEXT_NODE || text.nodeValue?.trim() !== '*') return;
  const mark = document.createElement('small');
  mark.setAttribute(STAR_ATTRIBUTE, '');
  mark.textContent = '*';
  cell.replaceChild(mark, text);
}

function markColumn(table: HTMLTableElement): void {
  const rows = table.tBodies[0]?.rows ?? table.rows;
  if (markedRows.get(table) === rows.length) return;
  markedRows.set(table, rows.length);
  const columns = new Set<number>();
  for (const flag of table.querySelectorAll<HTMLImageElement>(FLAG)) {
    const cell = flag.closest('td');
    if (cell) columns.add(cell.cellIndex);
  }
  for (const row of rows) {
    for (const index of columns) {
      const cell = row.cells[index];
      if (cell?.localName !== 'td') continue;
      wrapBareStar(cell);
      fillFlagSlot(cell);
    }
  }
}

/**
 * Fills the flag slot in a handle column when a row has no flag, so every handle in the column starts at one x and the
 * column has no hole. Codeforces leaves the image out for users without a country. A bare star before a handle gets an element, so the kit
 * can hang it in the gap after the flag.
 */
export const flagSlot: SkinAdapter = {
  name: 'flag-slot',
  selector: FLAG,
  reason: 'A missing flag is an absent image; CSS cannot draw a mark in its place without an element.',
  looks: 'skinned',
  when: 'parsed',
  adapt(element) {
    const table = element.closest('table');
    if (table) markColumn(table);
  },
  revert(element) {
    const table = element.closest('table');
    if (!table) return;
    markedRows.delete(table);
    for (const mark of table.querySelectorAll(`small[${STAR_ATTRIBUTE}]`)) mark.replaceWith(' *');
    clearFlagSlots(table);
  },
};
