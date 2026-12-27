import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { GridData } from '@/platforms/codeforces/components/contest-grid/grid-data';
import { switchContestsLayout } from '@/platforms/codeforces/contests-layout';
import { contestRows, contestSolvedMark } from '@/platforms/codeforces/skin/adapters/contest-rows';

import { drawLegend } from './grid-head';
import { attemptsOf, rolesOf, siblingsOf } from './model';

const { retry } = vi.hoisted(() => ({ retry: vi.fn() }));
const { loadGridData } = vi.hoisted(() => ({
  loadGridData: vi.fn<
    (
      contests: never,
      handle: string,
      label: never,
      options: { onChange: (data: GridData) => void },
    ) => {
      showContests: () => void;
      retry: () => void;
    }
  >(() => ({ showContests: () => undefined, retry })),
}));
vi.mock('./grid-data', () => ({ loadGridData }));
vi.mock('@/core/dom/user-gesture', () => ({ byUser: (handler: unknown) => handler }));
vi.mock('@/platforms/codeforces/session', () => ({ currentHandle: () => 'me' }));

const past = (id: number, name: string): string =>
  `<tr data-contestid="${String(id)}"><td>${name}<br><a href="/contest/${String(id)}">Enter »</a><br><a href="/contest/${String(id)}/virtual">Virtual participation »</a></td>
<td></td><td><span class="format-time">Dec/15/2026 17:35</span></td><td>02:00</td><td class="state"><a href="/contest/${String(id)}/standings">Final standings</a></td><td></td></tr>`;

const upcoming = `<tr data-contestid="9"><td>Codeforces Round 1142 (Div. 2)<br></td><td></td><td><span class="format-time">Dec/22/2036 17:35</span></td><td>03:00</td>
<td class="state"><div>Before start <span class="countdown"><span title="64:00:00">3 days</span></span></div></td><td><a href="/contestRegistration/9" class="red-link">Register »</a></td></tr>`;

const table = (rows: string): string =>
  `<div class="datatable"><div><table><tbody><tr><th>Name</th><th>Writers</th><th>Start</th><th>Length</th><th></th><th></th></tr>${rows}</tbody></table></div></div>`;

function draw(layout: string, older: readonly number[] = []): void {
  document.documentElement.dataset.ocContestsLayout = layout;
  document.body.innerHTML = `<div class="contestList">${table(upcoming)}<div class="contests-table">${table(
    past(3, 'Codeforces Round 1141 (Div. 2)') +
      past(2, 'Educational Codeforces Round 197 (Rated for Div. 2)') +
      past(1, 'Codeforces Round 1140 (Div. 3)') +
      older.map((id) => past(id, `Codeforces Round ${String(id)} (Div. 2)`)).join(''),
  )}</div></div>`;
  for (const row of document.querySelectorAll<HTMLElement>('tr[data-contestid]')) contestRows.adapt(row);
}

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const rows = (): HTMLElement[] => all('.oc-contest-grid__row');
const shown = (): number[] => rows().flatMap((row) => (row.hidden ? [] : Number(row.dataset.contest)));
const button = (label: string): HTMLElement | undefined =>
  all('.oc-contest-grid button').find((each) => each.textContent.startsWith(label));
/** The two lines over the grid. */
/** The head lines as a wide window shows them. */
const head = (): string[] =>
  all('.oc-contest-grid__totals > * > span').map((line) => {
    const copy = line.cloneNode(true) as HTMLElement;
    for (const words of copy.querySelectorAll('.oc-contest-grid__brief')) words.remove();
    return copy.textContent;
  });
const press = (key: string): void => {
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};
const words = (): string | null | undefined => document.activeElement?.getAttribute('aria-label');

const SOLVED_A = {
  log: [[3, 'A', 'OK', 1, 0, 'C', 0, 0, 0]],
  problems: [{ key: '3A', contestId: 3, index: 'A', name: 'A3', rating: 0, tags: [] }],
} as unknown as Parameters<typeof attemptsOf>[0];

async function give(
  problems: Record<number, string>,
  submissions: GridData['submissions'] = 'known',
  ratedIn: readonly number[] = [],
  oldSince: number | null = null,
): Promise<void> {
  await vi.waitFor(() => {
    expect(loadGridData).toHaveBeenCalled();
  });
  loadGridData.mock.lastCall?.[3].onChange({
    sources: {
      problemset: new Map(
        Object.entries(problems).map(([id, letters]) => [
          Number(id),
          Array.from(letters, (index) => ({ index, name: `${index}${id}`, rating: 0 })),
        ]),
      ),
      exact: new Map(),
      unanswered: new Set(),
      attempts: submissions === 'known' ? attemptsOf(SOLVED_A, [1, 2, 3]) : null,
      roles: rolesOf(SOLVED_A, ratedIn),
    },
    siblings: siblingsOf([], () => ''),
    submissions,
    oldSince,
    problemsFailed: false,
  });
}

describe('the grid of past contests', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    sessionStorage.clear();
    localStorage.clear();
    vi.clearAllMocks();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe(): void {
          // The first rows are drawn without it.
        }
        unobserve(): void {
          // As above.
        }
        disconnect(): void {
          // As above.
        }
      },
    );
  });

  afterEach(() => {
    for (const row of all('tr[data-contestid]')) contestRows.revert?.(row);
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.ocContestsLayout;
    document.body.innerHTML = '';
  });

  it.each(['lineup', 'board', 'table'])('has no element and loads nothing in %s', (layout) => {
    draw(layout);
    expect(all('.oc-contest-grid')).toEqual([]);
    expect(loadGridData).not.toHaveBeenCalled();
  });

  it('says where the contests of the user are when the page holds almost none, and shows the ones it has', async () => {
    draw('grid', [20, 21, 22, 23, 24, 25, 26]);
    await give({ 1: 'AB', 2: 'AB', 3: 'AB' }, 'known', [3, 70, 71]);
    expect(head()[0]).toBe('You took part in 1 of these 10 contests');
    const showAll = all('.oc-contest-grid__show-all')[0];
    expect([showAll?.textContent, showAll?.getAttribute('href')]).toEqual([
      'Show all 3',
      '/contests?filterTried=yesSubmissions',
    ]);
    button('Show it')?.click();
    expect(shown()).toEqual([3]);
    expect(button('Took part')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(button('Took part'));
    expect(head()[0]).toContain('left in 1 contest you took part in');
  });

  it('says that a blank cell is not rated yet, only among numbers and only while the page has one', () => {
    const words = (hasUnrated: boolean, ratingDisplay: 'shown' | 'hidden'): string | null => {
      const legend = document.createElement('div');
      drawLegend(
        legend,
        { ratingDisplay, revealAfterSolve: false },
        { isSignedIn: true, hasUnrated, onClose: () => undefined },
      );
      return legend.textContent;
    };
    expect(words(true, 'shown')).toContain('1400 = difficulty, blank = not rated yet');
    expect(words(false, 'shown')).not.toContain('blank');
    expect(words(true, 'hidden')).not.toContain('blank');
  });

  it('says when it shows old submissions, and tries again', async () => {
    draw('grid');
    await give({ 3: 'ABC', 2: 'AB', 1: 'A' }, 'known', [], Date.now() - 10 * 60_000);
    expect(head()[1]).toBe('Codeforces did not answer. Showing what was loaded 10 min ago.');
    button('Try again')?.click();
    expect(retry).toHaveBeenCalledOnce();
    await give({ 3: 'ABC', 2: 'AB', 1: 'A' });
    expect(head()[1]).toContain('This page');
    expect(button('Try again')).toBeUndefined();
  });

  it('says nothing of a thin page while the submissions are not known', async () => {
    draw('grid');
    await give({ 1: 'AB' }, 'loading', [70]);
    expect(head()[0]).toBe('Reading your submissions');
  });

  it('is drawn once, when it is first chosen', () => {
    draw('lineup');
    switchContestsLayout('grid');
    expect(rows()).toHaveLength(3);
    expect(all('.oc-contest-next')).toHaveLength(1);
    const [first] = rows();
    switchContestsLayout('table');
    switchContestsLayout('grid');
    expect(rows()[0]).toBe(first);
    expect(all('.oc-contest-next')).toHaveLength(1);
  });

  it('draws a row per contest with its title, day and own links', () => {
    draw('grid');
    expect(rows().map((row) => row.querySelector('.oc-contest-grid__name')?.textContent)).toEqual([
      'Round 1141',
      'Educational 197',
      'Round 1140',
    ]);
    expect(rows()[0]?.querySelector('.oc-contest-grid__date')?.textContent).toMatch(/^Dec 15/);
    expect(
      [...rows()[0]!.querySelectorAll('.oc-contest-grid__acts a')].map((link) => link.getAttribute('href')),
    ).toEqual(['/contest/3/standings', '/contest/3/virtual']);
  });

  it('moves by cell, keeps the column over rows, and End reaches Virtual', async () => {
    draw('grid');
    await give({ 3: 'ABC', 2: 'ABC', 1: 'ABC' });
    // The test page has no top layer and no boxes, so the tooltip opens nowhere and columns are given by hand.
    vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector: string) {
      return selector === ':focus-visible' ? false : Element.prototype.matches.call(this, selector);
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return new DOMRect(Number(this.dataset.track ?? 0) * 50, 0, 10, 10);
    });
    expect(all('.oc-contest-grid [tabindex="0"]')).toHaveLength(1);
    all('.oc-contest-grid [tabindex="0"]')[0]?.focus();
    press('ArrowRight');
    press('ArrowRight');
    expect(words()).toBe('B, B3, not tried');
    press('ArrowDown');
    expect(words()).toBe('B, B2, not tried');
    press('End');
    expect(document.activeElement?.getAttribute('href')).toBe('/contest/2/virtual');
    press('Home');
    expect(document.activeElement?.textContent).toBe('Educational 197');
    expect(all('.oc-contest-grid [tabindex="0"]')).toEqual([document.activeElement]);
    vi.restoreAllMocks();
  });

  it('counts what is solved and lets the count of Codeforces win', async () => {
    draw('grid');
    await give({ 3: 'ABC', 2: 'AB', 1: 'A' });
    const sums = (): (string | null)[] => all('.oc-contest-grid__sum').map((sum) => sum.textContent);
    expect(sums()).toEqual(['1/3', '2', '1']);
    expect(head()).toEqual(['1 solved, 2 left in 1 contest you took part in', 'This page: Dec 2026, 3 contests']);
    const state = document.querySelector('tr[data-contestid="2"] td.state');
    state?.insertAdjacentHTML('beforeend', '<div class="notice">Solved: 2 out of 2</div>');
    const notice = state?.querySelector<HTMLElement>('.notice');
    if (notice) contestSolvedMark.adapt(notice);
    expect(sums()).toEqual(['1/3', '2/2', '1']);
  });

  it('filters by kind for the tab, and by what the user did for every tab', async () => {
    draw('grid');
    await give({ 3: 'ABC', 2: 'AB', 1: 'A' });
    button('Took part')?.click();
    expect(shown()).toEqual([3]);
    button('Not tried')?.click();
    expect(shown()).toEqual([2, 1]);
    button('Div. 3')?.click();
    expect(shown()).toEqual([1]);
    expect(sessionStorage.getItem('oc-contest-grid')).toContain('div3');
    expect(sessionStorage.getItem('oc-contest-grid')).not.toContain('untried');
    expect(localStorage.getItem('oc-contest-grid')).toContain('untried');
  });

  it('says that it reads the submissions, or that they did not load, and hides no row until it knows them', async () => {
    localStorage.setItem('oc-contest-grid', '{"rows":"took"}');
    draw('grid');
    expect(all('.oc-contest-grid[data-pending]')).toHaveLength(1);
    await give({ 3: 'ABC', 2: 'AB', 1: 'A' }, 'loading');
    expect(all('.oc-contest-grid[data-pending]')).toEqual([]);
    expect(shown()).toEqual([3, 2, 1]);
    expect(head()[0]).toBe('Reading your submissions');
    expect(all('.oc-contest-grid__sum').map((sum) => sum.textContent)).toEqual(['3', '2', '1']);
    await give({ 3: 'ABC', 2: 'AB', 1: 'A' }, 'failed');
    expect(head()[0]).toContain('Your submissions did not load');
    expect(shown()).toEqual([3, 2, 1]);
    button('Retry')?.click();
    expect(retry).toHaveBeenCalledOnce();
    await give({ 3: 'ABC', 2: 'AB', 1: 'A' });
    expect(shown()).toEqual([3]);
    expect(all('.oc-contest-grid__retry')).toEqual([]);
  });

  it('keeps the legend closed after the user closed it once, and opens it from Key', () => {
    draw('grid');
    const isClosed = (): boolean => all('.oc-contest-grid[data-key-closed]').length === 1;
    expect(isClosed()).toBe(false);
    all('.oc-contest-grid__close')[0]?.click();
    expect(isClosed()).toBe(true);
    expect(localStorage.getItem('oc-contest-grid')).toContain('"keyClosed":true');
    button('Key')?.click();
    expect(isClosed()).toBe(false);
  });

  it('folds the filters of Codeforces behind one button', () => {
    draw('grid');
    const isOpen = (): boolean => document.documentElement.hasAttribute('data-oc-contest-filters-open');
    button('Filters')?.click();
    expect([isOpen(), button('Filters')?.getAttribute('aria-expanded')]).toEqual([true, 'true']);
    button('Filters')?.click();
    expect(isOpen()).toBe(false);
  });
});
