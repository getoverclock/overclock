import type { ContestInfoById, ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { OrganizationIndex, PeopleIndex } from '@/platforms/codeforces/people/people-search';
import type { Person } from '@/platforms/codeforces/people/people-store';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { commands } from './commands';
import type { PaletteData, ResultContext } from './palette-data';
import { buildItems } from './palette-results';

const problem = (key: string, name: string): ProblemsetProblem => ({
  key,
  contestId: parseInt(key, 10),
  index: key.replace(/^\d+/, ''),
  name,
  rating: 800,
  tags: [],
  solvedCount: 1,
});
const person = (handle: string, name: string, source: Person['sources'][number]): Person => ({
  handle,
  name,
  rating: 1500,
  sources: [source],
  visitedAt: 0,
});

const PROBLEMS = [
  problem('1A', 'Theatre Square'),
  problem('4A', 'Watermelon'),
  problem('10A', 'Sum'),
  problem('11A', 'Summer Sell-off'),
  problem('12A', 'Dora and C++'),
  problem('13A', 'A+B'),
  problem('14A', 'Bowls'),
  problem('15A', 'Seraphim the Owl'),
  problem('2294A', 'Lantern'),
];
const CONTESTS: ContestInfoById = {
  1: [7200, 1, 'Codeforces Beta Round 1', 1],
  2061: [7200, 50, 'IAEPC Preliminary Contest (Div. 1 + Div. 2)', 1],
  2100: [7200, 60, 'Codeforces Round 1141 (Div. 2)', 1],
  2101: [7200, 70, 'Codeforces Round 1140 (Div. 3)', 1],
  2102: [7200, 40, 'Codeforces Round 1100 (Div. 1)', 1],
  2150: [7200, 80, 'Summer Cup 2026', 1],
  2151: [7200, 90, 'Based on a true story', 1],
  2152: [7200, 95, 'Kotlin Heroes: Practice 9', 1],
  2294: [7200, 99, 'Codeforces Round 1142 (Div. 3)', 1],
};
const PEOPLE = [
  person('quiet_owl', 'Mina Park', 'visited'),
  person('absalom', 'Abel Stone', 'organization'),
  person('watermelon_fan', '', 'lookup'),
];

function context(change: Partial<PaletteData> = {}, live: ResultContext['liveHandles'] = () => []): ResultContext {
  const settings = { ...DEFAULT_SETTINGS };
  return {
    data: {
      settings,
      problems: PROBLEMS,
      contests: CONTESTS,
      upcoming: null,
      submissions: 'ready',
      solved: new Set(),
      tried: new Set(),
      upsolve: [],
      touched: new Set(),
      rating: 0,
      savedRead: true,
      ownRating: 0,
      ability: null,
      lastFail: null,
      todayEntries: null,
      recent: [],
      notes: [
        { key: '106905A', text: 'gym note on a tree', t: 1, name: 'A. Lab Tree' },
        { key: '4A', text: 'binary search the answer, base 26', t: 2, name: 'A. Watermelon' },
      ],
      problemsByContest: null,
      people: {
        people: new PeopleIndex(PEOPLE),
        byHandle: new Map(PEOPLE.map((known) => [known.handle, known])),
        details: new Map(),
        pictures: {},
        organizations: new OrganizationIndex([]),
      },
      ...change,
    },
    handle: 'me',
    question: null,
    showAll: '',
    showAllResults: () => undefined,
    pageActions: () => [],
    todayPlan: () => null,
    commands: () =>
      commands({ settings, handle: 'me', rating: 0, problems: null, solved: new Set(), openThemes: () => undefined }),
    chooseTheme: () => undefined,
    turnOnPeopleSearch: () => undefined,
    liveHandles: live,
  };
}

const rowsOf = (query: string, change: Partial<PaletteData> = {}) => buildItems(query, context(change));
const first = (query: string) => rowsOf(query).find((item) => !item.info);
const titles = (query: string, kind: string) =>
  rowsOf(query)
    .filter((item) => item.kind === kind)
    .map((item) => item.title);

describe('the first row of a search', () => {
  it.each([
    ['watermelon', 'Watermelon'],
    ['sum', 'Sum'],
    ['mina', 'quiet_owl'],
    ['c++', 'Dora and C++'],
    ['a+b', 'A+B'],
    ['practice', 'My practice'],
    ['submit', 'Submit'],
    ['status', 'Status'],
    ['standings', 'Standings'],
    ['favorites', 'Favourites'],
    ['messages', 'Talks'],
    ['blog', 'My blog'],
    ['new post', 'Write a blog entry'],
    ['new entry', 'Write a blog entry'],
    ['write blog', 'Write a blog entry'],
    ['new blog', 'Write a blog entry'],
    ['my comments', 'My comments'],
    ['comments', 'My comments'],
    ['tokyo', 'Theme: Tokyo Night'],
    ['answer binary search', 'Watermelon'],
    ['base 26', 'Watermelon'],
    ['v park', 'No problem'],
  ])('for %s is %s', (query, title) => {
    if (title === 'No problem') expect(rowsOf(query)[0]?.kind).not.toBe('Virtual');
    else expect(first(query)?.title).toBe(title);
  });

  it('is a problem and never a stranger with the same text', () => {
    const live = [{ handle: 'watermelon_9', rankClass: 'user-red', rankTitle: 'Grandmaster' }];
    const items = buildItems(
      'waterm',
      context({}, () => live),
    );
    expect(items[0]?.title).toBe('Watermelon');
    expect(items.at(-1)).toMatchObject({ title: 'watermelon_9', group: 'On Codeforces' });
  });

  it('puts a switch under Enter with its state, which turns over in its row', () => {
    expect(first('timer')).toMatchObject({
      setting: 'practiceTimer',
      isOn: true,
      turnedOver: { practiceTimer: false },
    });
    expect(first('practice timer')?.title).toBe('Practice timer: on');
  });
});

describe('contests by name', () => {
  it('match a division and not its digit elsewhere', () => {
    expect(titles('div 1', 'Contest')).toEqual([
      'IAEPC Preliminary Contest (Div. 1 + Div. 2)',
      'Codeforces Round 1100 (Div. 1)',
    ]);
    expect(titles('div 3', 'Contest')).toEqual(['Codeforces Round 1142 (Div. 3)', 'Codeforces Round 1140 (Div. 3)']);
  });

  it('puts the newest first, also when an older name has the words side by side', () => {
    const contests: ContestInfoById = {
      630: [7200, 1, 'Experimental Educational Round: Lab', 1],
      2293: [7200, 9, 'Educational Codeforces Round 197', 1],
    };
    // The older name starts a word with the whole text, so it would win on the words alone.
    const found = rowsOf('educational round', { contests }).map((item) => item.title);
    expect(found).toEqual(['Educational Codeforces Round 197', 'Experimental Educational Round: Lab']);
  });

  it('do not match inside a word', () => {
    expect(titles('mina', 'Contest')).toEqual([]);
  });
});

describe('ids and addresses', () => {
  it.each(['2294A', '2294/A', '2294 / A', '2294-A', 'CF2294A', 'cf 2294 a', 'problem 2294A', '#2294A'])(
    'finds the problem for %s',
    (query) => {
      expect(rowsOf(query).map((item) => item.title)).toEqual(['Lantern', 'Codeforces Round 1142 (Div. 3)']);
    },
  );

  it.each([
    ['https://codeforces.com/contest/2294/problem/A', 'Lantern', '/contest/2294/problem/A'],
    ['https://codeforces.com/problemset/problem/4/A', 'Watermelon', '/problemset/problem/4/A'],
    ['codeforces.com/contest/2294', 'Codeforces Round 1142 (Div. 3)', '/contest/2294'],
    ['/contest/2294', 'Codeforces Round 1142 (Div. 3)', '/contest/2294'],
    ['https://codeforces.com/profile/quiet_owl', '/profile/quiet_owl', '/profile/quiet_owl'],
    ['https://codeforces.com/blog/entry/1?locale=en#c', '/blog/entry/1', '/blog/entry/1?locale=en#c'],
  ])('opens the page of %s', (query, title, href) => {
    expect(rowsOf(query)).toMatchObject([{ title, href }]);
  });

  it.each([
    'https://codeforces.com//evil.example',
    'https://codeforces.com.evil.example/x',
    'https://evil.example/contest/1',
  ])('has no row that opens %s', (query) => {
    expect(rowsOf(query).some((item) => item.sub === 'Open this address')).toBe(false);
  });

  it('sends ids of gyms to the gym', () => {
    expect(first('106905')?.href).toBe('/gym/106905');
    expect(first('gym 106905')?.href).toBe('/gym/106905');
    expect(first('106905A')?.href).toBe('/gym/106905/problem/A');
  });

  it('has no row for an id that cannot exist', () => {
    for (const query of ['0', '000000', '5000', '1e9'])
      expect(rowsOf(query).filter((item) => item.href?.startsWith('/contest/'))).toEqual([]);
    expect(rowsOf('5000')[0]?.title).toBe('No contest 5000 yet. The newest is 2294');
  });
});

describe('notes', () => {
  it('open their problem, by its saved name, also on a gym problem', () => {
    expect(first('gym note')).toMatchObject({ kind: 'Note', title: 'Lab Tree', href: '/gym/106905/problem/A' });
  });
});

describe('solved and unsolved', () => {
  it('say that the submissions are not read, and count nothing', () => {
    for (const query of ['solved', 'unsolved']) {
      const items = rowsOf(query, { submissions: 'none' });
      expect(items.slice(0, 2).map((item) => item.title)).toEqual([
        'Your submissions are not loaded yet',
        'Load them on my profile',
      ]);
    }
  });
});

describe('the offer of people search', () => {
  it('stays away from a search that found something', () => {
    for (const query of ['watermelon', 'div 2', 'width', 'summer'])
      expect(rowsOf(query).some((item) => item.kind === 'People search')).toBe(false);
  });
});
