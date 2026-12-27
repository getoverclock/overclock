import { readParty } from '@/platforms/codeforces/party';
import { COLUMN_ATTRIBUTE, columnCell, headCells, nameTableColumns } from '@/platforms/codeforces/table-columns';

import type { SkinAdapter } from './adapter';

const removedHeadWidths = new WeakMap<Element, string>();
const OVERALL_RANK = /^(\s*\d+\s*)(\(\d+\))\s*$/;
const OVERALL_RANK_ATTRIBUTE = 'data-oc-overall-rank';
const joinedRanks = new WeakMap<Element, string>();
/** On the cell of a team, whose name and members take more than one line. */
const TEAM_ATTRIBUTE = 'data-oc-team';

/** A friends or room view prints "5 (1331)": the overall rank goes on its own quiet line, so the rank column keeps its width. */
function splitOverallRank(cell: Element): void {
  const text = cell.firstChild;
  if (!(text instanceof Text) || cell.childNodes.length !== 1) return;
  const parts = OVERALL_RANK.exec(text.data);
  if (!parts) return;
  joinedRanks.set(cell, text.data);
  const overall = document.createElement('span');
  overall.setAttribute(OVERALL_RANK_ATTRIBUTE, '');
  overall.textContent = parts[2] ?? '';
  text.data = parts[1] ?? '';
  cell.append(overall);
}

function joinOverallRank(cell: Element): void {
  const overall = cell.querySelector(`span[${OVERALL_RANK_ATTRIBUTE}]`);
  const original = joinedRanks.get(cell);
  if (!overall || original === undefined || !(cell.firstChild instanceof Text)) return;
  cell.firstChild.data = original;
  overall.remove();
  joinedRanks.delete(cell);
}

/**
 * Names the columns and gives the holder the number of each kind; the kit sizes the columns by both.
 */
function markStandingsHead(table: Element): void {
  nameTableColumns(table);
  const heads = headCells(table);
  const columns = heads.map((head) => head.getAttribute(COLUMN_ATTRIBUTE));
  for (const head of heads) {
    if (head.style.width === '') continue;
    removedHeadWidths.set(head, head.style.width);
    head.style.removeProperty('width');
  }
  const holder = table.parentElement;
  const countOf = (kind: string): string => String(columns.filter((column) => column === kind).length);
  holder?.setAttribute('data-oc-standings-holder', '');
  holder?.style.setProperty('--oc-problems', countOf('problem'));
  holder?.style.setProperty('--oc-standings-extras', countOf('extra'));
}

/**
 * Sizes the columns while the rows still arrive. Without it the first paint gives the participant column most of the
 * table, and every cell moves once the page is parsed.
 */
export const standingsHead: SkinAdapter = {
  name: 'standings-head',
  // The parser starts the second row only once the head row is complete.
  selector: 'table.standings tr:nth-child(2)',
  reason: 'The width rule needs the number of problem and extra columns, which a stylesheet cannot count.',
  looks: 'skinned',
  adapt(row) {
    const table = row.closest('table');
    if (table) markStandingsHead(table);
  },
};

/**
 * Sets the number of problem and extra columns of a standings table as custom properties on the table holder (on body
 * they restyle every element of the page), so the kit can size the columns by kind. Some contests have no
 * penalty column.
 */
export const standingsRows: SkinAdapter = {
  name: 'standings-rows',
  selector: 'table.standings',
  reason:
    'The standings width rule needs the number of problem columns on an ancestor of the page, and no inline width on the head cells.',
  looks: 'skinned',
  when: 'parsed',
  adapt(table) {
    markStandingsHead(table);
    for (const row of table.querySelectorAll('tr[participantid]')) {
      const rank = columnCell(row, 'rank');
      if (rank) splitOverallRank(rank);
      const contestant = row.querySelector('.contestant-cell');
      if (contestant && readParty(contestant).members.length > 1) contestant.setAttribute(TEAM_ATTRIBUTE, '');
    }
  },
  revert(table) {
    for (const row of table.querySelectorAll('tr[participantid]')) {
      const rank = columnCell(row, 'rank');
      if (rank) joinOverallRank(rank);
    }
    for (const cell of headCells(table)) {
      const width = removedHeadWidths.get(cell);
      if (width !== undefined) cell.style.width = width;
    }
    for (const cell of table.querySelectorAll(`[${TEAM_ATTRIBUTE}]`)) cell.removeAttribute(TEAM_ATTRIBUTE);
    const holder = table.parentElement;
    holder?.removeAttribute('data-oc-standings-holder');
    holder?.style.removeProperty('--oc-problems');
    holder?.style.removeProperty('--oc-standings-extras');
  },
};
