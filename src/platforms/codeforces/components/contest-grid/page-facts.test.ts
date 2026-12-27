import { activePageFilters, contestsOnAllPages, monthRange } from './page-facts';

const pager = (last: number, active: number): HTMLElement => {
  const root = document.createElement('div');
  root.innerHTML = `<div class="pagination">${[1, 2, last]
    .map((page) => `<span class="page-index${page === active ? ' active' : ''}" pageIndex="${String(page)}"></span>`)
    .join('')}</div>`;
  return root;
};

describe('what the page says about its list', () => {
  it('counts the filters of Codeforces that the address sets', () => {
    expect(activePageFilters('')).toBe(0);
    expect(activePageFilters('?filterRated=&filterTried=&filterSubstring=')).toBe(0);
    expect(activePageFilters('?filterTypes=div1&filterTypes=div2&filterTried=yesSubmissions&locale=en')).toBe(2);
  });

  it('takes the number of contests from the page numbers', () => {
    expect(contestsOnAllPages(100, pager(22, 1))).toBe(2200);
    expect(contestsOnAllPages(37, pager(22, 22))).toBe(2137);
    expect(contestsOnAllPages(100, document.createElement('div'))).toBeNull();
  });

  it.each([
    ['2026-12-15T17:35:00', '2026-01-04T12:00:00', 'Jan to Dec 2026'],
    ['2026-01-15T17:35:00', '2025-11-04T12:00:00', 'Nov 2025 to Jan 2026'],
    ['2026-12-15T17:35:00', '2026-12-04T12:00:00', 'Dec 2026'],
    ['', '', null],
  ])('%s and %s are %s', (newest, oldest, words) => {
    expect(monthRange(newest, oldest)).toBe(words);
  });
});
