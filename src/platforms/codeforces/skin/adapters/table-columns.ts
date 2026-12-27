import { applyColumnChoice, takeBackColumnChoice } from '@/platforms/codeforces/table-column-choice';
import { followColumnMoves } from '@/platforms/codeforces/table-column-moves';
import { nameRowColumns } from '@/platforms/codeforces/table-columns';

import type { SkinAdapter } from './adapter';

/**
 * Gives every head and cell of a data table the name of its column, which it keeps when the person moves the column.
 * Runs on the last cell the parser has added to a row, so a row that comes in two pieces is named in two steps, each
 * before it is painted. In every look, because a column can be moved in Classic before another look is chosen.
 */
export const tableColumns: SkinAdapter = {
  name: 'table-columns',
  selector: '.datatable > div > table > * > tr > :last-child',
  reason:
    'Codeforces lets a person move and hide the columns of a table, so a stylesheet cannot find one by its place.',
  looks: 'all',
  adapt(cell) {
    followColumnMoves();
    if (cell.parentElement) nameRowColumns(cell.parentElement);
  },
};

const tablesInChosenOrder = new WeakSet<Element>();

/**
 * Shows the columns the person chose for this kind of table. It runs on the first row under the heads, which is when
 * all heads are there, so nothing is painted in another order; the rows after it take the order of the heads.
 */
export const chosenColumns: SkinAdapter = {
  name: 'chosen-columns',
  selector: '.datatable > div > table > * > tr:nth-child(-n + 2) > td:last-child',
  reason: 'The order and the hidden columns are saved, and a stylesheet cannot move the cells of a table.',
  looks: 'skinned',
  adapt(cell) {
    const table = cell.closest('table');
    // A drag makes another cell the last one of its row, and that must not bring the order from before the drag back.
    if (!table || (tablesInChosenOrder.has(table) && document.readyState !== 'loading')) return;
    tablesInChosenOrder.add(table);
    applyColumnChoice(table);
  },
  revert(cell) {
    const table = cell.closest('table');
    if (!table) return;
    tablesInChosenOrder.delete(table);
    takeBackColumnChoice(table);
  },
};
