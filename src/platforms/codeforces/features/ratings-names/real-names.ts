import { el } from '@/core/dom/create-element';
import type { LeaderboardPerson } from '@/platforms/codeforces/api/queries';
import { handleOfLink, NATIVE_USER_HANDLE } from '@/platforms/codeforces/components/user-handle/user-handle';
import { rankAt } from '@/platforms/codeforces/rating-graph/model';
import { NAMES_ARRIVED_EVENT } from '@/platforms/codeforces/skin/adapters/ratings/page-search';
import { rankColorKey } from '@/platforms/codeforces/skin/adapters/ratings/rank-bands';
import {
  NAME_CELL_ATTRIBUTE,
  NAMES_FRAME_ATTRIBUTE,
} from '@/platforms/codeforces/skin/adapters/ratings/ratings-name-column';
import { columnCell } from '@/platforms/codeforces/table-columns';

/** The handle links in the Who column of the ratings leaderboard. */
export const LEADERBOARD_HANDLE_LINKS = `.ratingsDatatable td[data-oc-col="who"] > ${NATIVE_USER_HANDLE}`;

/**
 * Writes each person's real name into the empty Name cell of their row, with the full name as the title for a
 * name the ellipsis cuts, the year they joined into the Since cell when the page has one, and their highest rating
 * into the Peak cell. A row without a name keeps its empty cell, so no column moves. The search of the page then looks through the names too.
 */
export function fillNameCells(root: ParentNode, people: ReadonlyMap<string, LeaderboardPerson>): void {
  const frame = root.querySelector(`.ratingsDatatable[${NAMES_FRAME_ATTRIBUTE}]`);
  if (!frame) return;
  for (const cell of frame.querySelectorAll<HTMLElement>(`td[${NAME_CELL_ATTRIBUTE}]`)) {
    const link = columnCell(cell.parentElement, 'who')?.querySelector<HTMLAnchorElement>(NATIVE_USER_HANDLE);
    const handle = link ? handleOfLink(link) : null;
    const person = handle === null ? undefined : people.get(handle);
    if (person?.name) {
      cell.textContent = person.name;
      cell.title = person.name;
    }
    const since = columnCell(cell.parentElement, 'since');
    if (person?.joinYear && since) since.textContent = String(person.joinYear);
    const peakCell = columnCell(cell.parentElement, 'peak');
    if (person?.peak !== undefined && peakCell) {
      // The kept answer can be a week old, and the row is of now: a new record shows at once.
      const rating = Number.parseInt(columnCell(cell.parentElement, 'rating')?.textContent ?? '', 10);
      const peak = Math.max(person.peak, Number.isNaN(rating) ? 0 : rating);
      peakCell.replaceChildren(
        el('span', { class: 'oc-list-peak', 'data-oc-rank-band': rankColorKey(rankAt(peak)) }, String(peak)),
      );
    }
  }
  frame.dispatchEvent(new Event(NAMES_ARRIVED_EVENT));
}
