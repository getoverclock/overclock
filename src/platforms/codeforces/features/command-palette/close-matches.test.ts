import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { OrganizationIndex, PeopleIndex } from '@/platforms/codeforces/people/people-search';
import type { Person } from '@/platforms/codeforces/people/people-store';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import type { ResultContext } from './palette-data';
import { groupOf, type PaletteItem } from './palette-list';
import { buildItems } from './palette-results';
import { searchItems } from './search-results';

const problem = (key: string, name: string): ProblemsetProblem => ({
  key,
  contestId: parseInt(key, 10),
  index: key.replace(/^\d+/, ''),
  name,
  rating: 800,
  tags: [],
  solvedCount: 1,
});
const person = (handle: string, change: Partial<Person> = {}): Person => ({
  handle,
  name: '',
  rating: 1500,
  sources: ['friend'],
  visitedAt: 0,
  ...change,
});

function context(people: Person[] = [], commands: PaletteItem[] = []): ResultContext {
  return {
    data: {
      settings: { ...DEFAULT_SETTINGS },
      problems: [problem('4A', 'Watermelon'), problem('71A', 'Way Too Long Words')],
      contests: { 2000: [7200, 1_700_000_000, 'Codeforces Round 960 (Div. 2)', 1] },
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
      notes: [{ key: '4A', text: 'Remember the parity trick', t: 1, name: '' }],
      problemsByContest: null,
      people: {
        people: new PeopleIndex(people),
        byHandle: new Map(people.map((known) => [known.handle.toLowerCase(), known])),
        details: new Map(),
        pictures: {},
        organizations: new OrganizationIndex([]),
      },
    },
    handle: 'me',
    question: null,
    showAll: '',
    showAllResults: () => undefined,
    pageActions: () => [],
    todayPlan: () => null,
    commands: () => commands,
    chooseTheme: () => undefined,
    turnOnPeopleSearch: () => undefined,
    liveHandles: () => [],
  };
}

const close = (items: readonly PaletteItem[]): string[] =>
  items.filter((item) => item.group === 'Close matches').map((item) => item.title);

describe('close matches', () => {
  it.each([
    ['watermleon', 'Watermelon'],
    ['wtermelon', 'Watermelon'],
    ['paritty trick', 'Watermelon'],
    ['codeforcs round 960', 'Codeforces Round 960 (Div. 2)'],
  ])('finds %s with a typing error', (query, title) => {
    const items = searchItems(context(), query);
    expect(close(items)).toContain(title);
    expect(items.some((item) => item.title.startsWith('No problem'))).toBe(false);
  });

  it('puts a friend with a typing error under every better match, in a group of its own', () => {
    const items = searchItems(context([person('Watermaker'), person('zoe')]), 'watermel');
    const titles = items.map((item) => item.title);
    expect(titles.indexOf('Watermelon')).toBeLessThan(titles.indexOf('Watermaker'));
    const friend = items.find((item) => item.title === 'Watermaker');
    expect(friend && groupOf(friend)).toBe('Close matches');
  });

  it('shows none while somebody known starts with the text', () => {
    const items = searchItems(context([person('shubham_k'), person('shubbam_k')]), 'shubham');
    expect(close(items)).toEqual([]);
  });

  it('finds a friend by name with two letters in the wrong order', () => {
    const items = searchItems(context([person('qq_lab', { name: 'Shubham Kapoor' })]), 'shubahm');
    expect(close(items)).toEqual(['qq_lab']);
  });

  it('finds a command after > only when nothing matches better', () => {
    const commands: PaletteItem[] = [
      { kind: 'Setting', title: 'Practice timer: on' },
      { kind: 'Setting', title: 'Contest list: grid' },
    ];
    expect(buildItems('>pratcice', context([], commands)).map((item) => item.title)).toEqual(['Practice timer: on']);
    expect(close(buildItems('>grid', context([], commands)))).toEqual([]);
  });
});
