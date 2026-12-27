import {
  NAME_CELL_ATTRIBUTE,
  ratingsNameColumn,
} from '@/platforms/codeforces/skin/adapters/ratings/ratings-name-column';

import { fillNameCells } from './real-names';

const LONG_NAME = 'Maximiliana Alessandra Bartholomea Featherstonehaugh-Ravindranathan von Oberkirchen-Castellanos';

function leaderboard(handles: readonly string[]): HTMLElement {
  document.body.innerHTML = `<div id="pageContent"><div class="datatable ratingsDatatable"><table>
    <tr><th></th><th>Who</th><th>#</th><th>=</th></tr>
    ${handles.map((handle, i) => `<tr><td>${String(i + 1)}</td><td><a href="/profile/${handle}" class="rated-user user-red">${handle}</a></td><td>10</td><td>2500</td></tr>`).join('')}
  </table></div></div>`;
  const frame = document.querySelector<HTMLElement>('.ratingsDatatable');
  if (!frame) throw new Error('no frame');
  ratingsNameColumn.adapt(frame);
  return frame;
}

function columnTexts(frame: HTMLElement, column: number): string[] {
  return [...frame.querySelectorAll('tr')].map((row) => row.children[column]?.textContent.trim() ?? '');
}

describe('the ratings Name column', () => {
  it('adds a Name head and an empty cell after Who in every row before any name arrives', () => {
    const frame = leaderboard(['tourist', 'Benq']);
    expect(columnTexts(frame, 2)).toEqual(['Name', '', '']);
    expect(frame.querySelectorAll(`td[${NAME_CELL_ATTRIBUTE}]`)).toHaveLength(2);
    expect(columnTexts(frame, 3)).toEqual(['Organization', '', '']);
    expect(columnTexts(frame, 5)).toEqual(['Peak', '', '']);
    expect(columnTexts(frame, 6)).toEqual(['=', '2500', '2500']);
  });

  it('fills a name with the full name as its title, and leaves a row without a name empty', () => {
    const frame = leaderboard(['tourist', 'Benq', 'jiangly']);
    fillNameCells(
      document,
      new Map([
        ['tourist', { name: 'Ada Rivers', joinYear: 2010 }],
        ['Benq', { name: '', joinYear: 2011 }],
      ]),
    );
    expect(columnTexts(frame, 2)).toEqual(['Name', 'Ada Rivers', '', '']);
    expect(frame.querySelector(`td[${NAME_CELL_ATTRIBUTE}]`)?.getAttribute('title')).toBe('Ada Rivers');
  });

  it('finds the person of a row wherever the column stands', () => {
    const frame = leaderboard(['tourist', 'Benq']);
    for (const row of frame.querySelectorAll('tr')) row.append(...[...row.children].slice(1, 2));
    fillNameCells(document, new Map([['Benq', { name: 'Ada Rivers', joinYear: null }]]));
    expect(columnTexts(frame, 1)).toEqual(['Name', '', 'Ada Rivers']);
  });

  it('keeps a long name whole in the cell and its title, for the ellipsis and the tooltip', () => {
    const frame = leaderboard(['Um_nik']);
    fillNameCells(document, new Map([['Um_nik', { name: LONG_NAME, joinYear: null }]]));
    const cell = frame.querySelector(`td[${NAME_CELL_ATTRIBUTE}]`);
    expect(cell?.textContent).toBe(LONG_NAME);
    expect(cell?.getAttribute('title')).toBe(LONG_NAME);
  });

  it('fills the join years on the page of an organization only, in a column that stands from the start', () => {
    const people = new Map([
      ['tourist', { name: 'Ada Rivers', joinYear: 2010 }],
      ['Benq', { name: '', joinYear: null }],
    ]);
    expect(columnTexts(leaderboard(['tourist']), 3)).toEqual(['Organization', '']);
    history.replaceState(null, '', '/ratings/organization/77');
    try {
      const frame = leaderboard(['tourist', 'Benq']);
      expect(columnTexts(frame, 3)).toEqual(['Since', '', '']);
      fillNameCells(document, people);
      expect(columnTexts(frame, 3)).toEqual(['Since', '2010', '']);
      expect(columnTexts(frame, 4)).toEqual(['#', '10', '10']);
      ratingsNameColumn.revert?.(frame);
      expect(columnTexts(frame, 2)).toEqual(['#', '10', '10']);
    } finally {
      history.replaceState(null, '', '/');
    }
  });

  it('shows the highest rating in the colour of its own rank, and a new record at once', () => {
    const frame = leaderboard(['tourist', 'Benq', 'jiangly']);
    fillNameCells(
      document,
      new Map([
        ['tourist', { name: '', joinYear: null, peak: 3100 }],
        ['Benq', { name: '', joinYear: null, peak: 2390 }],
      ]),
    );
    expect(columnTexts(frame, 5)).toEqual(['Peak', '3100', '2500', '']);
    fillNameCells(document, new Map([['tourist', { name: '', joinYear: null, peak: 1650 }]]));
    const row = frame.querySelectorAll('tr')[1];
    const rating = row?.lastElementChild;
    if (rating) rating.textContent = '1500';
    fillNameCells(document, new Map([['tourist', { name: '', joinYear: null, peak: 1650 }]]));
    expect(row?.querySelector('.oc-list-peak')?.getAttribute('data-oc-rank-band')).toBe('blue');
  });

  it('tells the search of the page when the names are in their cells', () => {
    const frame = leaderboard(['tourist']);
    const names: string[] = [];
    frame.addEventListener('oc-ratings-names-arrived', () => names.push(...columnTexts(frame, 2)));
    fillNameCells(document, new Map([['tourist', { name: 'Ada', joinYear: null }]]));
    expect(names).toEqual(['Name', 'Ada']);
  });

  it('adds the column once, and takes it out again for Classic', () => {
    const frame = leaderboard(['tourist']);
    ratingsNameColumn.adapt(frame);
    expect(frame.querySelectorAll(`[${NAME_CELL_ATTRIBUTE}]`)).toHaveLength(2);
    ratingsNameColumn.revert?.(frame);
    expect(columnTexts(frame, 2)).toEqual(['#', '10']);
  });
});
