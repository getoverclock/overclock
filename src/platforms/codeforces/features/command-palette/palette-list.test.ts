import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';

import { formatSolveCount, groupOf, isCodeforcesId, renderItems } from './palette-list';

describe('palette list', () => {
  it('formats solve counts compactly', () => {
    expect(formatSolveCount(950)).toBe('×950');
    expect(formatSolveCount(1000)).toBe('×1.0k');
    expect(formatSolveCount(12_345)).toBe('×12k');
  });

  it('groups items by kind, keeping unknown kinds as their own group', () => {
    expect(groupOf({ kind: 'Filter', title: '' })).toBe('Problems');
    expect(groupOf({ kind: 'Standings', title: '' })).toBe('Contests');
    expect(groupOf({ kind: 'This problem', title: '' })).toBe('This problem');
  });

  it('treats only problem and contest ids as ids', () => {
    expect(isCodeforcesId('2297B')).toBe(true);
    expect(isCodeforcesId('1915F1')).toBe(true);
    expect(isCodeforcesId('#1915')).toBe(true);
    expect(isCodeforcesId('1300 to 1600')).toBe(false);
    expect(isCodeforcesId('4A · just now')).toBe(false);
    expect(isCodeforcesId('Spoilers')).toBe(false);
  });

  it('starts every label on one edge: every row has a tile, and the one of a problem holds its letter and its state', () => {
    const firstClasses = (items: Parameters<typeof renderItems>[0]['items']): (string | undefined)[] =>
      renderItems({
        items,
        active: 0,
        settings: DEFAULT_SETTINGS,
        onHover: () => undefined,
        onChoose: () => undefined,
      })
        .filter((row) => row.classList.contains('oc-palette__item'))
        .map((row) => row.firstElementChild?.className);
    const solved = { kind: 'Problem', title: 'Watermelon', sub: '4A', solved: true };
    const tried = { kind: 'Problem', title: 'Theatre Square', sub: '1A', solved: false, tried: true };
    const untouched = { kind: 'Problem', title: 'Spreadsheets', sub: '1B', solved: false, tried: false };
    const page = { kind: 'Go to', title: 'Problemset' };
    expect(firstClasses([solved, tried, untouched, page])).toEqual([
      'oc-palette__tile is-letter is-solved',
      'oc-palette__tile is-letter is-tried',
      'oc-palette__tile is-letter',
      'oc-palette__tile',
    ]);
  });

  it('draws the logo of an institute from the folder of the logos, also for the row of the own institute', () => {
    const [row] = renderItems({
      items: [
        { kind: 'Organization', title: 'IIT Guwahati', organization: { logo: 'iitg.webp', flag: null, people: 0 } },
      ],
      active: 0,
      settings: DEFAULT_SETTINGS,
      onHover: () => undefined,
      onChoose: () => undefined,
    }).filter((item) => item.classList.contains('oc-palette__item'));
    expect(row?.querySelector('.is-logo > img')?.getAttribute('src')).toMatch(/\/institutions\/logos\/iitg\.webp$/);
  });

  it('never highlights an info row, so Enter on a list of only info rows has no highlighted target', () => {
    const rows = renderItems({
      items: [
        { kind: 'Keys', title: 'Open this palette', info: true },
        { kind: 'Keys', title: 'Search', info: true },
      ],
      active: 0,
      settings: DEFAULT_SETTINGS,
      onHover: () => undefined,
      onChoose: () => undefined,
    });
    expect(rows.filter((row) => row.classList.contains('is-active'))).toEqual([]);
    expect(rows.filter((row) => row.getAttribute('aria-selected') === 'true')).toEqual([]);
  });
});

describe('a person row', () => {
  const metaOf = (rating: number, sub?: string): (string | null)[] => {
    const [, row] = renderItems({
      items: [{ kind: 'Profile', title: 'rohan', person: { name: 'Rohan Das', rating }, ...(sub ? { sub } : {}) }],
      active: 0,
      settings: DEFAULT_SETTINGS,
      onHover: () => undefined,
      onChoose: () => undefined,
    });
    return [...row!.querySelector('.oc-palette__meta')!.children].map((node) => node.textContent);
  };

  it('says why the person is listed, before the rating and without one', () => {
    expect(metaOf(1900, 'Friend')).toEqual(['Friend', '1900']);
    expect(metaOf(0, 'Your organization')).toEqual(['Your organization']);
    expect(metaOf(1900)).toEqual(['1900']);
  });
});

describe('problem ratings in the palette', () => {
  const rowText = (settings: Partial<Settings>, solved = false): HTMLElement => {
    const [, row] = renderItems({
      items: [{ kind: 'Problem', title: 'Watermelon', sub: '4A', rating: 1700, solved }],
      active: 0,
      settings: { ...DEFAULT_SETTINGS, ...settings },
      onHover: () => undefined,
      onChoose: () => undefined,
    });
    return row!;
  };

  it('shows the number, the color of the level or the hidden mark', () => {
    expect(rowText({}).querySelector('.oc-palette__rating')?.textContent).toBe('1700');
    const color = rowText({ ratingDisplay: 'color' });
    expect(color.querySelector('.oc-rating-level')?.getAttribute('aria-label')).toBe('Expert level');
    expect(color.outerHTML).not.toContain('1700');
    const hidden = rowText({ ratingDisplay: 'hidden' });
    expect(hidden.textContent).toContain('Hidden');
    expect(hidden.outerHTML).not.toContain('1700');
  });

  it('shows the number of a solved problem only when the user reveals ratings after a solve', () => {
    expect(rowText({ ratingDisplay: 'color' }, true).textContent).toContain('1700');
    expect(rowText({ ratingDisplay: 'hidden', revealAfterSolve: false }, true).outerHTML).not.toContain('1700');
  });
});
