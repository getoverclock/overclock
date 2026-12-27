import { describe, expect, it } from 'vitest';

import { BOARD_CONTESTS, boardId, withBoardContests } from './derived-board';

const LIST =
  '<div class="contestList"><table><tr><th>Name</th></tr><tr data-contestId="1"><td>Old</td></tr></table></div><table><tr><td>Past</td></tr></table>';

describe('the invented contest list of Board', () => {
  it('has the chosen contests in place of the upcoming ones, and leaves the past ones', () => {
    document.body.innerHTML = withBoardContests(LIST, [0, 3, 8]);
    const rows = [...document.querySelectorAll<HTMLTableRowElement>('tr[data-contestid]')];
    expect(rows.map((row) => row.dataset.contestid)).toEqual([0, 3, 8].map(boardId));
    expect(rows.map((row) => row.cells.length)).toEqual([6, 6, 6]);
    expect(rows[1]?.cells[0]?.textContent).toBe(BOARD_CONTESTS[3]?.name);
    expect(document.querySelectorAll('table')).toHaveLength(2);
    expect(document.body.textContent).toContain('Past');
  });

  it('says when the page has no upcoming list', () => {
    expect(() => withBoardContests('<p></p>', [0])).toThrow('no upcoming table');
  });
});
