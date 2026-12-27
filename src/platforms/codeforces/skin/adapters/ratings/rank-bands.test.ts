import { GRAPH_RANKS, rankAt } from '@/platforms/codeforces/rating-graph/model';
import { nameTableColumns } from '@/platforms/codeforces/table-columns';
import { DEFAULT_SETTINGS, saveSettings } from '@/settings/settings';

import { clearPageSearch, filterList, pageSearch } from './page-search';
import {
  BAND_CLASS,
  bandWords,
  INACTIVE_CLASS,
  listPage,
  OWN_ROW_ATTRIBUTE,
  placeOfCell,
  rankBands,
  rankRange,
  rankTotals,
  ratingsRankBands,
  ratingsRankTitles,
} from './rank-bands';

const RATINGS = [3200, 3000, 2999, 2400, 2399, 1600, 1599, 1200, 1199, 0];

/** A page of the list with invented people `p0`, `p1` and so on, signed in as `me`. */
function page(
  ratings: readonly number[],
  { me = '', at = 1, of = 1, places = ratings.map((_, i) => String(i + 1)) } = {},
): HTMLElement {
  const rows = ratings.map(
    (rating, i) =>
      `<tr><td>${places[i] ?? ''}</td><td><a href="/profile/p${String(i)}" class="rated-user">p${String(i)}</a></td><td>10</td><td>${String(rating)}</td></tr>`,
  );
  const marks = Array.from({ length: of }, (_, i) => i + 1).map(
    (index) => `<span class="page-index${index === at ? ' active' : ''}" pageIndex="${String(index)}"></span>`,
  );
  document.body.innerHTML = `<div class="lang-chooser"><a href="/profile/${me}">${me}</a></div>
    <div id="pageContent"><div class="datatable ratingsDatatable"><table>
    <tr><th></th><th>Who</th><th>#</th><th>=</th></tr>${rows.join('')}</table></div>
    ${of > 1 ? `<div class="pagination">${marks.join('')}</div>` : ''}</div>`;
  const frame = document.querySelector<HTMLElement>('.ratingsDatatable');
  const table = frame?.querySelector('table');
  if (!frame || !table) throw new Error('no frame');
  // Every look names the columns, so the names are part of the page that a revert brings back.
  nameTableColumns(table);
  return frame;
}

const ranked = (ratings: readonly number[]): { rating: number; place: number | null }[] =>
  ratings.map((rating, at) => ({ rating, place: at + 1 }));

const titles = (frame: Element): string[] =>
  [...frame.querySelectorAll<HTMLElement>(`.${BAND_CLASS}`)]
    .filter((band) => !band.hidden)
    .map((band) => [...band.children].map((part) => part.textContent).join('|'));

describe('rankBands', () => {
  it('cuts the list at every rank limit and counts the people of each part', () => {
    expect(rankBands(ranked(RATINGS)).map(({ rank, first, people }) => [rank.id, first, people])).toEqual([
      ['legendary-grandmaster', 0, 2],
      ['international-grandmaster', 2, 1],
      ['grandmaster', 3, 1],
      ['international-master', 4, 1],
      ['expert', 5, 1],
      ['specialist', 6, 1],
      ['pupil', 7, 1],
      ['newbie', 8, 2],
    ]);
    expect(rankBands([])).toEqual([]);
  });

  it('writes the limits of every rank, with no gap between two of them', () => {
    expect(rankRange(rankAt(1700))).toBe('1600 to 1899');
    expect(rankRange(rankAt(3500))).toBe('3000 and up');
    expect(rankRange(rankAt(100))).toBe('under 1200');
    expect(new Set(GRAPH_RANKS.map(rankRange)).size).toBe(GRAPH_RANKS.length);
  });

  it('says whose count it is, and where the first part of a later page started', () => {
    const [first, second] = rankBands(ranked([1700, 1650, 1500]));
    if (!first || !second) throw new Error('no bands');
    expect(bandWords(first, { page: 1, pages: 1 })).toEqual({ range: '1600 to 1899', people: '2 people' });
    expect(bandWords(second, { page: 1, pages: 1 }).people).toBe('1 person');
    expect(bandWords(first, { page: 2, pages: 3 })).toEqual({
      range: '1600 to 1899, continued from page 1',
      people: '2 on this page',
    });
    expect(bandWords(second, { page: 2, pages: 3 }).range).toBe('1400 to 1599');
  });
});

describe('placeOfCell', () => {
  it('reads the place in the list, never the one in the world, and none from a dash', () => {
    const cells = ['12', ' 12 (645) ', '1 (3260)', '1\u00a0(3260)', '-', ' - ', '', '- (4)'];
    expect(cells.map(placeOfCell)).toEqual([12, 12, 1, 1, null, null, null, null]);
  });
});

describe('people without a place', () => {
  const mixed = { places: ['1 (3260)', '2 (4100)', '-', '-', '-'] };
  const inactiveTitles = (frame: Element): string[] =>
    [...frame.querySelectorAll<HTMLElement>(`.${INACTIVE_CLASS}`)]
      .filter((title) => !title.hidden)
      .map((title) => [...title.children].map((part) => part.textContent).join('|'));

  it('come under one title of their own, with ranks that start again', () => {
    const frame = page([1700, 1500, 2100, 1650, 1450], mixed);
    const native = frame.innerHTML;
    ratingsRankBands.adapt(frame);
    expect(inactiveTitles(frame)).toEqual(['Not active in the last 6 months||3 people']);
    expect(frame.querySelector(`.${INACTIVE_CLASS}`)?.nextElementSibling?.textContent).toContain('Master');
    expect(titles(frame).map((title) => title.split('|')[0])).toEqual([
      'Expert',
      'Specialist',
      'Master',
      'Expert',
      'Specialist',
    ]);
    expect(filterList(frame, 'p0')).toBe(1);
    expect(inactiveTitles(frame)).toEqual([]);
    expect(filterList(frame, '3260')).toBe(0);
    expect(filterList(frame, 'p3')).toBe(1);
    expect(inactiveTitles(frame)).toHaveLength(1);
    filterList(frame, '');
    ratingsRankBands.revert?.(frame);
    frame.removeAttribute('style');
    expect(frame.innerHTML).toBe(native);
  });

  it('start a page that has nobody else', () => {
    const frame = page([1900, 1300], { at: 3, of: 3, places: ['-', '-'] });
    ratingsRankBands.adapt(frame);
    expect(inactiveTitles(frame)).toEqual(['Not active in the last 6 months|continued from page 2|2 on this page']);
    expect(titles(frame)[0]).toBe('Candidate Master|1900 to 2099|1 on this page');
  });

  it('count in each rank once, from the highest rank', () => {
    const people = [1700, 1500, 2100, 1650].map((rating, at) => ({ rating, place: at < 2 ? at + 1 : null }));
    expect(rankTotals(rankBands(people)).map(({ rank, people: count }) => [rank.id, count])).toEqual([
      ['master', 1],
      ['expert', 2],
      ['specialist', 1],
    ]);
  });
});

describe('ratingsRankBands', () => {
  it('puts a title over each rank, keeps the order of the rows, and takes all of it out for Classic', () => {
    const frame = page(RATINGS, { me: 'P5' });
    const native = frame.innerHTML;
    const order = [...frame.querySelectorAll('tr a')].map((link) => link.textContent);
    ratingsRankBands.adapt(frame);
    ratingsRankBands.adapt(frame);
    expect(titles(frame)).toHaveLength(8);
    expect(titles(frame)[0]).toBe('Legendary Grandmaster|3000 and up|2 people');
    expect([...frame.querySelectorAll('tr a')].map((link) => link.textContent)).toEqual(order);
    expect([...frame.querySelectorAll(`[${OWN_ROW_ATTRIBUTE}] a`)].map((link) => link.textContent)).toEqual(['p5']);
    ratingsRankBands.revert?.(frame);
    frame.removeAttribute('style');
    expect(frame.innerHTML).toBe(native);
  });

  it('puts each title in with its row, from that row and the one before, and counts at the end', () => {
    const frame = page([2450, 2410, 1700, 1650, 2500, 1500]);
    const rows = [...frame.querySelectorAll('tr')];
    for (const row of rows.slice(5)) if (row.cells[0]) row.cells[0].textContent = '-';
    const list = rows[0]?.parentElement;
    for (const row of rows.slice(1)) row.remove();
    const heads: string[][] = [];
    for (const row of rows.slice(1)) {
      list?.append(row);
      ratingsRankTitles.adapt(row);
      heads.push(titles(frame).map((title) => title.split('|')[0] ?? ''));
    }
    expect(heads[0]).toEqual(['Grandmaster']);
    expect(heads[1]).toEqual(['Grandmaster']);
    expect(heads[2]).toEqual(['Grandmaster', 'Expert']);
    expect(heads.at(-1)).toEqual(['Grandmaster', 'Expert', 'Grandmaster', 'Specialist']);
    expect(frame.querySelectorAll('.oc-list-inactive')).toHaveLength(1);
    expect(rows[5]?.previousElementSibling?.previousElementSibling?.className).toBe('oc-list-inactive');
    const before = frame.querySelectorAll('.oc-rank-band, .oc-list-inactive').length;
    ratingsRankBands.adapt(frame);
    expect(frame.querySelectorAll('.oc-rank-band, .oc-list-inactive')).toHaveLength(before);
    expect(titles(frame)[1]).toBe('Expert|1600 to 1899|2 people');
    expect(frame.querySelector('.oc-list-inactive .oc-rank-band__people')?.textContent).toBe('2 people');
  });

  it('gives every title the emblem of its rank, also for a group of one person', () => {
    const frame = page([2650, 1950, 1000]);
    ratingsRankBands.adapt(frame);
    const names = [...frame.querySelectorAll(`.${BAND_CLASS}__name`)];
    expect(names.map((name) => name.textContent)).toEqual(['International Grandmaster', 'Candidate Master', 'Newbie']);
    expect(names.map((name) => name.querySelector<HTMLElement>('.oc-emblem')?.dataset.ocEmblem)).toEqual([
      rankAt(2650).id,
      rankAt(1950).id,
      rankAt(1000).id,
    ]);
  });

  it('marks the place of the flag of a person without a country as the row arrives', () => {
    const frame = page([1700, 1650]);
    const [, first, second] = frame.querySelectorAll('tr');
    second?.querySelector('a')?.insertAdjacentHTML('beforebegin', '<img class="standings-flag" src="in.png">');
    for (const row of [first, second]) if (row) ratingsRankTitles.adapt(row);
    const mark = first?.querySelector('[data-oc-no-country]');
    expect(mark?.getAttribute('title')).toBe('No country set');
    expect(mark?.nextElementSibling?.localName).toBe('a');
    expect(second?.querySelector('[data-oc-no-country]')).toBeNull();
    ratingsRankBands.revert?.(frame);
    expect(frame.querySelector('[data-oc-no-country]')).toBeNull();
  });

  it('marks no row for a visitor and reads the page of the list from the pager', () => {
    const frame = page([1700, 1500], { at: 2, of: 4 });
    expect(listPage(document)).toEqual({ page: 2, pages: 4 });
    ratingsRankBands.adapt(frame);
    expect(frame.querySelector(`[${OWN_ROW_ATTRIBUTE}]`)).toBeNull();
    expect(titles(frame)).toEqual([
      'Expert|1600 to 1899, continued from page 1|1 on this page',
      'Specialist|1400 to 1599|1 on this page',
    ]);
  });

  it('is no row of the table, so the table search of Codeforces neither shows, counts nor matches a title', () => {
    const frame = page(RATINGS);
    ratingsRankBands.adapt(frame);
    expect(frame.querySelectorAll('tr')).toHaveLength(RATINGS.length + 1);
    expect(frame.querySelector('table')?.rows).toHaveLength(RATINGS.length + 1);
  });
});

describe('the search of the page', () => {
  it('leaves the people that match and the titles over them', () => {
    const frame = page(RATINGS, { me: 'p5' });
    ratingsRankBands.adapt(frame);
    expect(filterList(frame, ' P3 ')).toBe(1);
    expect(titles(frame)).toEqual(['Grandmaster|2400 to 2599|1 person']);
    expect(filterList(frame, 'grandmaster')).toBe(0);
    expect(filterList(frame, 'you')).toBe(0);
    expect(titles(frame)).toEqual([]);
    expect(filterList(frame, '')).toBe(RATINGS.length);
    expect(titles(frame)).toHaveLength(8);
  });

  it('finds a name without its accents', () => {
    const frame = page([1700]);
    const cell = frame.querySelector('td:nth-child(3)');
    if (cell) cell.textContent = 'Zoë Núñez';
    expect(filterList(frame, 'zoe nunez')).toBe(1);
  });

  it('says when no one matches, and shows everyone again after a clear and for Classic', async () => {
    await saveSettings({ palette: DEFAULT_SETTINGS.palette });
    const frame = page(RATINGS);
    ratingsRankBands.adapt(frame);
    const stop = new AbortController();
    const field = pageSearch(frame, stop.signal).querySelector('input');
    if (!field) throw new Error('no field');
    const type = (text: string): void => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
    };
    const shown = (): number => [...frame.querySelectorAll('tr')].filter((row) => !row.hidden).length;
    type('<b>zz</b>');
    expect(frame.querySelector('.oc-list-empty')?.textContent).toBe('No one on this page matches "<b>zz</b>".');
    expect(shown()).toBe(1);
    await vi.waitFor(() => {
      expect(frame.querySelector('.oc-list-empty')?.textContent).toMatch(/ Press \S+ to search everyone\.$/);
    });
    clearPageSearch(frame);
    expect(field.value).toBe('');
    expect(shown()).toBe(RATINGS.length + 1);
    expect(frame.querySelector('.oc-list-empty')).toBeNull();
    type('p1');
    stop.abort();
    expect(shown()).toBe(RATINGS.length + 1);
  });
});
