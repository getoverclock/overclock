import { el } from '@/core/dom/create-element';
import { COLUMN_ATTRIBUTE, columnCell, nameRowColumns } from '@/platforms/codeforces/table-columns';

import type { SkinAdapter } from './adapter';

const HACKS_COLUMN = 'hacks';
/** The line under the score of each hack cell that is shown, or null while the cell has no hacks. */
const lines = new WeakMap<Element, HTMLElement | null>();

function hacksInWords(successful: number, unsuccessful: number): string {
  if (!successful) return `${String(unsuccessful)} unsuccessful hack${unsuccessful === 1 ? '' : 's'}`;
  const words = `${String(successful)} successful hack${successful === 1 ? '' : 's'}`;
  return unsuccessful ? `${words}, ${String(unsuccessful)} unsuccessful` : words;
}

/** Codeforces writes "+9 : -2", or one of the two numbers. */
function hacksLine(text: string): HTMLElement | null {
  const count = (sign: string): number => Number(new RegExp(`\\${sign}\\s*(\\d+)`).exec(text)?.[1] ?? 0);
  const successful = count('+');
  const unsuccessful = count('-');
  if (!successful && !unsuccessful) return null;
  const words = hacksInWords(successful, unsuccessful);
  return el('span', { class: 'oc-hacks', role: 'img', title: words, 'aria-label': words }, [
    ...(successful ? [el('span', { class: 'oc-hacks__good' }, `+${String(successful)}`)] : []),
    ...(successful && unsuccessful ? [' '] : []),
    ...(unsuccessful ? [el('span', { class: 'oc-hacks__bad' }, `\u2212${String(unsuccessful)}`)] : []),
  ]);
}

function showHacks(cell: Element): void {
  lines.get(cell)?.remove();
  const line = hacksLine(cell.textContent);
  lines.set(cell, line);
  if (line) columnCell(cell.parentElement, 'total')?.append(line);
}

/** The parser fills a cell after it is in the page, and a script of the page can write a hack later. */
const watcher = new MutationObserver((records) => {
  const changed = new Set<Element>();
  for (const { target } of records) {
    const cell = (target instanceof Element ? target : target.parentElement)?.closest('td');
    if (cell && lines.has(cell)) changed.add(cell);
  }
  for (const cell of changed) showHacks(cell);
});

/**
 * Shows the hacks of a person under the score. The column of Codeforces is empty in most contests, which only its last
 * row tells, so it is hidden from the first row on and stays in its place for the scripts of the page.
 */
export const standingsHacks: SkinAdapter = {
  name: 'standings-hacks',
  selector: 'table.standings tr[participantid] > td:not([problemid]):not(.contestant-cell)',
  reason: 'The hacks have a cell of their own, and a stylesheet cannot put their numbers in the cell of the score.',
  looks: 'skinned',
  adapt(cell) {
    if (cell.parentElement) nameRowColumns(cell.parentElement);
    if (cell.getAttribute(COLUMN_ATTRIBUTE) !== HACKS_COLUMN) return;
    showHacks(cell);
    watcher.observe(cell, { childList: true, characterData: true, subtree: true });
  },
  revert(cell) {
    lines.get(cell)?.remove();
    lines.delete(cell);
  },
};
