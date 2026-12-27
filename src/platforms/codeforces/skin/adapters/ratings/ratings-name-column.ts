import { el } from '@/core/dom/create-element';
import type { SkinAdapter } from '@/platforms/codeforces/skin/adapters/adapter';
import { applyColumnChoice } from '@/platforms/codeforces/table-column-choice';
import { COLUMN_ATTRIBUTE, columnCell } from '@/platforms/codeforces/table-columns';

import { placeScope } from './place-scope';

/** Marks the Name head and cells this adapter adds; the ratings-names feature fills the cells. */
export const NAME_CELL_ATTRIBUTE = 'data-oc-ratings-name';
/** Marks the Since head and cells: the year a person joined, on the page of one organization only. */
export const SINCE_CELL_ATTRIBUTE = 'data-oc-ratings-since';
/** Marks the Organization head and cells, on every list but the one of an organization. */
export const ORGANIZATION_CELL_ATTRIBUTE = 'data-oc-ratings-organization';
/** Marks the Peak head and cells: the highest rating the person has had. */
export const PEAK_CELL_ATTRIBUTE = 'data-oc-ratings-peak';
/** On the table's frame while it has the added columns. */
export const NAMES_FRAME_ATTRIBUTE = 'data-oc-ratings-names';

interface AddedColumn {
  readonly name: string;
  readonly head: string;
  readonly mark: string;
  /** The tip of the head. */
  readonly title?: string;
}

const NAME: AddedColumn = { name: 'name', head: 'Name', mark: NAME_CELL_ATTRIBUTE };
const ORGANIZATION: AddedColumn = {
  name: 'organization',
  head: 'Organization',
  mark: ORGANIZATION_CELL_ATTRIBUTE,
};
const SINCE: AddedColumn = {
  name: 'since',
  head: 'Since',
  mark: SINCE_CELL_ATTRIBUTE,
  title: 'The year this person joined Codeforces',
};
const PEAK: AddedColumn = {
  name: 'peak',
  head: 'Peak',
  mark: PEAK_CELL_ATTRIBUTE,
  title: 'The highest rating this person has had',
};
const ADDED = [NAME, ORGANIZATION, SINCE, PEAK];

/**
 * The ratings leaderboard gets the columns Name and Organization after Who, and Peak before Rating, with a head and one
 * empty cell per row from the first paint, so the table keeps its shape when the values arrive. The page of an
 * organization has the column Since in place of Organization, which tells seniors from juniors. Runs on the table's frame before table-shape, which then sizes the columns.
 */
export const ratingsNameColumn: SkinAdapter = {
  name: 'ratings-name-column',
  selector: '#pageContent .datatable.ratingsDatatable',
  reason:
    'A stylesheet cannot add a table column, and a cell for each row must be in the table before the names arrive.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => url.pathname.startsWith('/ratings'),
  adapt(frame) {
    const table = frame.querySelector('table');
    if (!table || frame.hasAttribute(NAMES_FRAME_ATTRIBUTE)) return;
    const [head, ...body] = table.rows;
    if (!head || head.cells.length < 3) return;
    const afterWho = [NAME, placeScope(location.pathname)?.kind === 'organization' ? SINCE : ORGANIZATION];
    const draggable = columnCell(head, 'who')?.getAttribute('draggable') ?? null;
    const headOf = ({ name, head: words, mark, title }: AddedColumn): HTMLElement =>
      el('th', { [mark]: '', [COLUMN_ATTRIBUTE]: name, title: title ?? null, draggable }, words);
    const cellOf = ({ name, mark }: AddedColumn): HTMLElement => el('td', { [mark]: '', [COLUMN_ATTRIBUTE]: name });
    columnCell(head, 'who')?.after(...afterWho.map(headOf));
    columnCell(head, 'contests')?.after(headOf(PEAK));
    for (const row of body) {
      if (row.cells.length < 3) continue;
      columnCell(row, 'who')?.after(...afterWho.map(cellOf));
      columnCell(row, 'contests')?.after(cellOf(PEAK));
    }
    frame.setAttribute(NAMES_FRAME_ATTRIBUTE, '');
    applyColumnChoice(table);
  },
  revert(frame) {
    if (!frame.hasAttribute(NAMES_FRAME_ATTRIBUTE)) return;
    for (const cell of frame.querySelectorAll(ADDED.map(({ mark }) => `[${mark}]`).join())) cell.remove();
    frame.removeAttribute(NAMES_FRAME_ATTRIBUTE);
  },
};
