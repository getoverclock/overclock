import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { ContestInfoById, ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { PeopleIndex } from '@/platforms/codeforces/people/people-search';
import type { Person } from '@/platforms/codeforces/people/people-store';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { commands } from './commands';
import { pageActions } from './page-actions';
import type { PaletteData, ResultContext } from './palette-data';
import { groupOf, type PaletteItem } from './palette-list';
import type { PageContext } from './palette-query';
import { buildItems } from './palette-results';
import { loadOrganizations } from './people-rows';
import { hasSettingIcon } from './row-icons';
import { KINDS, type SearchKind } from './search-kinds';
import { kindCounts } from './search-results';
import { inOneSpelling, inOtherLayout, withLatinId } from './typed-words';

/*
 * What people type and what must stand first for it. A new name of a page or a setting goes here with the words that
 * people used when they could not find it.
 */

const problem = (key: string, name: string, rating: number, ...tags: string[]): ProblemsetProblem => ({
  key,
  contestId: parseInt(key, 10),
  index: key.replace(/^\d+/, ''),
  name,
  rating,
  tags,
  solvedCount: 1000,
});
const PROBLEMS = [
  // The name of a well-known person too: the whole handle must win.
  problem('76F', 'Lantern', 2300),
  problem('1A', 'Theatre Square', 1000, 'math'),
  problem('4A', 'Watermelon', 800, 'brute force', 'math'),
  problem('4C', 'Registration System', 1300, 'data structures', 'hashing'),
  problem('10A', 'Power Consumption Calculation', 900, 'implementation'),
  problem('71A', 'Way Too Long Words', 800, 'strings'),
  problem('158A', 'Next Round', 800, 'implementation'),
  problem('189A', 'Cut Ribbon', 1300, 'dp', 'brute force'),
  problem('231A', 'Team', 800, 'greedy'),
  problem('263A', 'Beautiful Matrix', 800, 'implementation'),
  problem('282A', 'Bit++', 800, 'implementation'),
  problem('327A', 'Flipping Game', 1200, 'dp', 'greedy'),
  problem('339A', 'Helpful Maths', 800, 'greedy', 'strings'),
  problem('455A', 'Boredom', 1500, 'dp'),
  problem('546A', 'Soldier and Bananas', 800, 'math'),
  problem('580C', 'Kefa and Park', 1500, 'dfs and similar', 'trees'),
  problem('686B', 'Little Robber Girl\u2019s Zoo', 1100, 'sortings'),
  problem('979C', 'Kuro and Walking Route', 1600, 'dfs and similar', 'trees'),
  problem('1000F', 'One Occurrence', 2400, 'data structures'),
  problem('1399E1', 'Weights Division (easy version)', 2000, 'trees', 'greedy'),
  problem('1462F', 'The Treasure of The Segments', 1800, 'binary search'),
  problem('1829E', 'The Lakes', 1100, 'graphs', 'dfs and similar'),
  problem('1829F', 'Forever Winter', 1300, 'graphs'),
  problem('1850H', 'The Third Letter', 1700, 'graphs'),
  problem('1900A', 'Cover in Water', 800, 'greedy'),
  problem('1900D', 'Small GCD', 2000, 'number theory'),
  problem('1913A', 'Rating Increase', 800, 'implementation'),
  problem('1934D', 'XOR Break', 1900, 'bitmasks'),
  problem('1985H', 'Maximize the Largest Component', 1900, 'graphs', 'dsu'),
  problem('2000A', 'Primary Task', 800, 'math'),
  problem('2050F', 'Maximum modulo equality', 1700, 'math'),
];
const CONTESTS: ContestInfoById = {
  1: [7200, 1, 'Codeforces Beta Round 1', 1],
  4: [7200, 2, 'Codeforces Beta Round 4 (Div. 2 Only)', 1],
  1900: [7200, 40, 'Codeforces Round 911 (Div. 2)', 1],
  1985: [7200, 50, 'Codeforces Round 952 (Div. 4)', 1],
  2061: [7200, 60, 'IAEPC Preliminary Contest (Codeforces Round 999, Div. 1 + Div. 2)', 1],
  2071: [7200, 62, 'Codeforces Round 1007 (Div. 2)', 1],
  2086: [7200, 65, 'Educational Codeforces Round 177 (Rated for Div. 2)', 1],
  2097: [7200, 70, 'Neowise Labs Contest 1 (Codeforces Round 1018, Div. 1 + Div. 2)', 1],
  2111: [7200, 75, 'Educational Codeforces Round 179 (Rated for Div. 2)', 1],
  2147: [7200, 80, 'Global Round 29', 1],
  2150: [7200, 85, 'Codeforces Round 1053 (Div. 1)', 1],
  2170: [7200, 90, 'Good Bye 2025', 1],
};
const person = (handle: string, name: string, rating: number, ...sources: Person['sources']): Person => ({
  handle,
  name,
  rating,
  sources,
  visitedAt: 0,
});
const PEOPLE = [
  person('quiet_owl', 'Mina Park', 1500, 'friend'),
  person('theo_marlow', 'Theo Marlow', 1342, 'friend'),
  person('setsuna_k', 'Setsuna Kato', 1910, 'friend'),
  person('nimbus.fox', 'Rohan Vale', 1644, 'organization'),
  person('ThunderRidge', '', 2413, 'top'),
  person('Lantern', '', 3500, 'top'),
  person('iris_iitk', 'Iris Dey', 1210, 'visited'),
];

const files = (path: string): string =>
  readFileSync(join(process.cwd(), 'public/institutions', path.split('/institutions/')[1] ?? ''), 'utf8');

const HOME: PageContext = { kind: 'other' };
const PROBLEM_PAGE: PageContext = {
  kind: 'problem',
  cid: 4,
  idx: 'A',
  base: '/problemset/problem/4/A',
  inProblemset: true,
};
let data: PaletteData;

function context(page: PageContext): ResultContext {
  const settings = { ...DEFAULT_SETTINGS };
  const rows = commands({
    settings,
    handle: 'me_me',
    rating: 1500,
    problems: PROBLEMS,
    solved: new Set(),
    openThemes: () => undefined,
  });
  return {
    data,
    handle: 'me_me',
    question: null,
    showAll: '',
    showAllResults: () => undefined,
    pageActions: () =>
      pageActions({ page, lastFail: null, switchedOff: new Set(), editorialHref: null, stepProblem: () => undefined }),
    todayPlan: () => null,
    commands: () => rows,
    chooseTheme: () => undefined,
    turnOnPeopleSearch: () => undefined,
    liveHandles: () => [],
  };
}

const firstRow = (typed: string, page: PageContext = HOME): PaletteItem | undefined =>
  buildItems(typed, context(page)).find((item) => !item.info);

beforeAll(async () => {
  fakeBrowser.reset();
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(new Response(files(url)))),
  );
  data = {
    settings: { ...DEFAULT_SETTINGS },
    problems: PROBLEMS,
    contests: CONTESTS,
    upcoming: [
      [2180, 'Codeforces Round 1060 (Div. 2)', Date.now() / 1000 + 90_000],
    ] as unknown as PaletteData['upcoming'],
    submissions: 'ready',
    solved: new Set(),
    tried: new Set(),
    upsolve: [],
    touched: new Set(),
    rating: 1500,
    savedRead: true,
    ownRating: 1500,
    ability: null,
    lastFail: null,
    todayEntries: null,
    recent: [],
    notes: [
      { key: '189A', text: 'coins: count the pieces, not the length', t: 2, name: 'A. Cut Ribbon' },
      { key: '580C', text: 'carry the number of cats in a row down the tree', t: 1, name: 'C. Kefa and Park' },
    ],
    problemsByContest: null,
    people: {
      people: new PeopleIndex(PEOPLE),
      byHandle: new Map(PEOPLE.map((known) => [known.handle.toLowerCase(), known])),
      details: new Map(),
      pictures: {},
      organizations: await loadOrganizations(),
    },
  };
});
afterAll(() => {
  vi.unstubAllGlobals();
});

type Expected = readonly [typed: string, kind: SearchKind, title: string];

const SETTINGS: readonly Expected[] = [
  ['th', 'settings', 'Theme\u2026'],
  ['the', 'settings', 'Theme\u2026'],
  ['them', 'settings', 'Theme\u2026'],
  ['skin', 'settings', 'Theme\u2026'],
  ['colour', 'settings', 'Theme\u2026'],
  ['color', 'settings', 'Theme\u2026'],
  ['colors', 'settings', 'Theme\u2026'],
  ['color scheme', 'settings', 'Theme\u2026'],
  ['dark', 'settings', 'Dark themes\u2026'],
  ['dark mode', 'settings', 'Dark themes\u2026'],
  ['dark theme', 'settings', 'Dark themes\u2026'],
  ['night mode', 'settings', 'Dark themes\u2026'],
  ['black theme', 'settings', 'Dark themes\u2026'],
  ['light', 'settings', 'Light themes\u2026'],
  ['light mode', 'settings', 'Light themes\u2026'],
  ['white theme', 'settings', 'Light themes\u2026'],
  ['tokyo night', 'settings', 'Theme: Tokyo Night'],
  ['nord', 'settings', 'Theme: Nord'],
  ['se', 'settings', 'Customize Overclock'],
  ['set', 'settings', 'Customize Overclock'],
  ['settings', 'settings', 'Customize Overclock'],
  ['setting', 'settings', 'Customize Overclock'],
  ['cu', 'settings', 'Customize Overclock'],
  ['customization', 'settings', 'Customize Overclock'],
  ['customisation', 'settings', 'Customize Overclock'],
  ['customize', 'settings', 'Customize Overclock'],
  ['customise', 'settings', 'Customize Overclock'],
  ['preferences', 'settings', 'Customize Overclock'],
  ['options', 'settings', 'Customize Overclock'],
  ['config', 'settings', 'Customize Overclock'],
  ['extension', 'settings', 'Customize Overclock'],
  ['overclock', 'settings', 'Customize Overclock'],
  ['gear', 'settings', 'Customize Overclock'],
  ['hide tags', 'settings', 'Hide problem tags: off'],
  ['tags', 'settings', 'Hide problem tags: off'],
  ['hide ratings', 'settings', 'Problem ratings'],
  ['difficulty', 'settings', 'Problem ratings'],
  ['font', 'settings', 'Reading width'],
  ['font size', 'settings', 'Reading width'],
  ['width', 'settings', 'Reading width'],
  ['layout', 'settings', 'Problem layout'],
  ['split view', 'settings', 'Problem layout'],
  ['side by side', 'settings', 'Problem layout'],
  ['rating graph', 'settings', "Use Codeforces' own graph: off"],
  ['timer', 'settings', 'Practice timer: on'],
  ['stopwatch', 'settings', 'Practice timer: on'],
  ['zen', 'settings', 'Zen mode on problem pages: off'],
  ['focus mode', 'settings', 'Zen mode on problem pages: off'],
  ['sound', 'settings', 'Sounds: off'],
  ['mute', 'settings', 'Sounds: off'],
  ['sound pack', 'settings', 'Sound profile'],
  ['notifications', 'settings', 'Desktop notification'],
  ['shortcuts', 'settings', 'Single-key shortcuts: on'],
  ['hotkeys', 'settings', 'Single-key shortcuts: on'],
  ['syntax highlighting', 'settings', 'Code colours in the editor: on'],
];

const PAGES: readonly Expected[] = [
  ['no', 'pages', 'Notes'],
  ['notes', 'pages', 'Notes'],
  ['my notes', 'pages', 'Notes'],
  ['fr', 'pages', 'Friends'],
  ['friends', 'pages', 'Friends'],
  ['my friends', 'pages', 'Friends'],
  ['ra', 'pages', 'Rating'],
  ['rating', 'pages', 'Rating'],
  ['leaderboard', 'pages', 'Rating'],
  ['submit', 'pages', 'Submit'],
  ['submit code', 'pages', 'Submit'],
  ['su', 'pages', 'Submit'],
  ['standings', 'pages', 'Standings'],
  ['ranklist', 'pages', 'Standings'],
  ['scoreboard', 'pages', 'Standings'],
  ['pr', 'pages', 'Problemset'],
  ['problems', 'pages', 'Problemset'],
  ['problem set', 'pages', 'Problemset'],
  ['archive', 'pages', 'Problemset'],
  ['co', 'pages', 'Contests'],
  ['contests', 'pages', 'Contests'],
  ['register', 'pages', 'Contests'],
  ['gym', 'pages', 'Gym'],
  ['me', 'pages', 'My profile'],
  ['profile', 'pages', 'My profile'],
  ['my profile', 'pages', 'My profile'],
  ['me_me', 'pages', 'My profile'],
  ['my submissions', 'pages', 'My submissions'],
  ['my solutions', 'pages', 'My submissions'],
  ['practice', 'pages', 'My practice'],
  ['training', 'pages', 'My practice'],
  ['favorites', 'pages', 'Favourites'],
  ['bookmarks', 'pages', 'Favourites'],
  ['saved', 'pages', 'Favourites'],
  ['messages', 'pages', 'Talks'],
  ['inbox', 'pages', 'Talks'],
  ['blog', 'pages', 'My blog'],
  ['groups', 'pages', 'Groups'],
  ['calendar', 'pages', 'Calendar'],
  ['schedule', 'pages', 'Calendar'],
  ['upcoming', 'pages', 'Contests'],
  ['help', 'pages', 'Help'],
  ['faq', 'pages', 'Help'],
  ['edu', 'pages', 'Edu'],
  ['api', 'pages', 'API'],
  ['home', 'pages', 'Home'],
  ['custom test', 'pages', 'Custom test'],
  ['ide', 'pages', 'Custom test'],
  ['compiler', 'pages', 'Custom test'],
  ['password', 'pages', 'Codeforces account settings'],
  ['account settings', 'pages', 'Codeforces account settings'],
  ['codeforces settings', 'pages', 'Codeforces account settings'],
  ['email', 'pages', 'Codeforces account settings'],
  ['random', 'pages', 'Random unsolved problem near my level'],
  ['my college', 'pages', 'People from my organization'],
  ['my institute', 'pages', 'People from my organization'],
  ['upsolve queue', 'pages', 'Upsolve queue'],
];

const PROBLEM_WORDS: readonly Expected[] = [
  ['4a', 'problems', 'Watermelon'],
  ['4A', 'problems', 'Watermelon'],
  ['4/a', 'problems', 'Watermelon'],
  ['1900', 'problems', 'XOR Break'],
  ['1900a', 'problems', 'Cover in Water'],
  ['wa', 'problems', 'Watermelon'],
  ['water', 'problems', 'Watermelon'],
  ['watermelon', 'problems', 'Watermelon'],
  ['theatre', 'problems', 'Theatre Square'],
  ['the la', 'problems', 'The Lakes'],
  ['kefa', 'problems', 'Kefa and Park'],
  ['bit++', 'problems', 'Bit++'],
  ['dp', 'problems', 'Cut Ribbon'],
  ['dp 1500', 'problems', 'Boredom'],
  ['1500 dp', 'problems', 'Boredom'],
  ['graphs', 'problems', 'The Lakes'],
  ['trees 1600', 'problems', 'Kuro and Walking Route'],
  ['1800-1900', 'problems', 'The Treasure of The Segments'],
  ['gree', 'problems', 'Topic: greedy'],
  ['grap', 'problems', 'Topic: graphs'],
];

const CONTEST_WORDS: readonly Expected[] = [
  ['good bye', 'contests', 'Good Bye 2025'],
  ['goodbye', 'contests', 'Good Bye 2025'],
  ['global round', 'contests', 'Global Round 29'],
  ['edu 179', 'contests', 'Educational Codeforces Round 179 (Rated for Div. 2)'],
  ['round 952', 'contests', 'Codeforces Round 952 (Div. 4)'],
  ['div 4', 'contests', 'Codeforces Round 952 (Div. 4)'],
  ['neowise', 'contests', 'Neowise Labs Contest 1 (Codeforces Round 1018, Div. 1 + Div. 2)'],
  ['next contest', 'contests', 'Codeforces Round 1060 (Div. 2)'],
  ['next round', 'problems', 'Next Round'],
  ['round 1060', 'contests', 'Codeforces Round 1060 (Div. 2)'],
];

const PEOPLE_WORDS: readonly Expected[] = [
  ['quiet', 'people', 'quiet_owl'],
  ['quiet_owl', 'people', 'quiet_owl'],
  ['@quiet_owl', 'people', 'quiet_owl'],
  ['mina', 'people', 'quiet_owl'],
  ['mina park', 'people', 'quiet_owl'],
  ['theo', 'people', 'theo_marlow'],
  ['setsu', 'people', 'setsuna_k'],
  ['rohan', 'people', 'nimbus.fox'],
  ['thunder', 'people', 'ThunderRidge'],
  ['lantern', 'people', 'Lantern'],
];

const PLACES: readonly Expected[] = [
  ['iit', 'organizations', 'Indian Institutes of Technology (IIT)'],
  ['iits', 'organizations', 'Indian Institutes of Technology (IIT)'],
  ['nit', 'organizations', 'National Institutes of Technology (NIT)'],
  ['iiit', 'organizations', 'Institutes of Information Technology (IIIT)'],
  ['iit bombay', 'organizations', 'IIT Bombay'],
  ['iitb', 'organizations', 'IIT Bombay'],
  ['iit kanpur', 'organizations', 'IIT Kanpur'],
  ['nit trichy', 'organizations', 'NIT Trichy'],
  ['mit', 'organizations', 'MIT'],
  ['buet', 'organizations', 'BUET'],
  ['stanford', 'organizations', 'Stanford University'],
  ['harvard', 'organizations', 'Harvard University'],
  ['itmo', 'organizations', 'ITMO University'],
  ['tsinghua', 'organizations', 'Tsinghua University'],
  ['ivy league', 'organizations', 'Ivy League'],
  ['tokyo', 'places', 'Tokyo'],
  ['mumbai', 'places', 'Mumbai'],
  ['bangalore', 'places', 'Bengaluru'],
  ['india', 'places', 'India'],
  ['bangladesh', 'places', 'Bangladesh'],
  ['usa', 'places', 'United States'],
  ['united states', 'places', 'United States'],
  ['uk', 'places', 'United Kingdom'],
  ['russia', 'places', 'Russia'],
  ['korea', 'places', 'South Korea'],
  ['vietnam', 'places', 'Vietnam'],
];

const NOTES: readonly Expected[] = [
  ['coins', 'notes', 'Cut Ribbon'],
  ['number of cats', 'notes', 'Kefa and Park'],
  ['my notes cats', 'notes', 'Kefa and Park'],
  ['notes coins', 'notes', 'Cut Ribbon'],
];

const RUSSIAN: readonly Expected[] = [
  ['\u0442\u0435\u043c\u0430', 'settings', 'Theme\u2026'],
  ['\u0442\u0435\u043c\u043d\u0430\u044f \u0442\u0435\u043c\u0430', 'settings', 'Dark themes\u2026'],
  ['\u0442\u0451\u043c\u043d\u0430\u044f \u0442\u0435\u043c\u0430', 'settings', 'Dark themes\u2026'],
  ['\u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438', 'settings', 'Customize Overclock'],
  ['\u0437\u0432\u0443\u043a', 'settings', 'Sounds: off'],
  ['\u0440\u0435\u0439\u0442\u0438\u043d\u0433', 'pages', 'Rating'],
  ['\u0437\u0430\u0434\u0430\u0447\u0438', 'pages', 'Problemset'],
  ['\u0441\u043e\u0440\u0435\u0432\u043d\u043e\u0432\u0430\u043d\u0438\u044f', 'pages', 'Contests'],
  ['\u0434\u0440\u0443\u0437\u044c\u044f', 'pages', 'Friends'],
  ['\u0437\u0430\u043c\u0435\u0442\u043a\u0438', 'pages', 'Notes'],
  ['\u043e\u0442\u043f\u0440\u0430\u0432\u0438\u0442\u044c', 'pages', 'Submit'],
  ['\u043f\u043e\u043b\u043e\u0436\u0435\u043d\u0438\u0435', 'pages', 'Standings'],
  ['\u0434\u043f 1500', 'problems', 'Boredom'],
  ['\u0433\u0440\u0430\u0444\u044b', 'problems', 'The Lakes'],
  ['4\u0430', 'problems', 'Watermelon'],
  ['4\u0410', 'problems', 'Watermelon'],
  ['1900\u0434', 'problems', 'Small GCD'],
  // The keys of "theme", "settings", "watermelon" and "friends" in the Russian layout.
  ['\u0435\u0440\u0443\u044c\u0443', 'settings', 'Theme\u2026'],
  ['\u044b\u0443\u0435\u0435\u0448\u0442\u043f\u044b', 'settings', 'Customize Overclock'],
  ['\u0446\u0444\u0435\u0443\u043a\u044c\u0443\u0434\u0449\u0442', 'problems', 'Watermelon'],
  ['\u0430\u043a\u0448\u0443\u0442\u0432\u044b', 'pages', 'Friends'],
];

describe('the first result of what people type', () => {
  const tables = {
    'a setting': SETTINGS,
    'a page': PAGES,
    'a problem': PROBLEM_WORDS,
    'a contest': CONTEST_WORDS,
    'a person': PEOPLE_WORDS,
    'an institute or a place': PLACES,
    'a note': NOTES,
    'Russian words and keys': RUSSIAN,
  };

  it('covers at least 150 inputs', () => {
    expect(Object.values(tables).flat().length).toBeGreaterThan(200);
  });

  describe.each(Object.entries(tables))('for %s', (_name, table) => {
    it.each(table)('"%s" gives %s: %s', (typed, kind, title) => {
      const row = firstRow(typed);
      expect([row?.of, row?.title]).toEqual([kind, title]);
    });
  });

  it.each([
    ['themee', 'Theme\u2026'],
    ['setings', 'Customize Overclock'],
    ['custumize', 'Customize Overclock'],
    ['customizaton', 'Customize Overclock'],
    ['freinds', 'Friends'],
    ['standigns', 'Standings'],
    ['watermellon', 'Watermelon'],
    ['raitng', 'Rating'],
    ['problmset', 'Problemset'],
    ['submti', 'Submit'],
    ['bagladesh', 'Bangladesh'],
    ['standford', 'Stanford University'],
  ])('with a typing error, "%s", is %s', (typed, title) => {
    expect(firstRow(typed)?.title).toBe(title);
  });

  it.each([
    ['submit', 'Write and submit'],
    ['zen', 'Zen mode'],
    ['samples', 'Run samples'],
    ['next', 'Next problem'],
    ['copy', 'Copy sample input'],
  ])('on a problem page "%s" is its own action: %s', (typed, title) => {
    document.body.innerHTML =
      '<div class="sample-test"><div class="input"><div class="input-output-copier"></div></div></div>';
    expect(firstRow(typed, PROBLEM_PAGE)?.title).toBe(title);
    document.body.replaceChildren();
  });
});

describe('the groups of a search', () => {
  const rowsOf = (typed: string): PaletteItem[] => buildItems(typed, context(HOME));
  const headings = (typed: string): string[] => [...new Set(rowsOf(typed).map(groupOf))];

  it('has the best match on top, then its group, then the others in one order that never changes', () => {
    expect(headings('th')).toEqual(['Best match', 'Overclock settings', 'People', 'Problems', 'Places']);
    expect(headings('iit')).toEqual(['Best match', 'Organizations', 'People']);
    for (const typed of ['the', 'co', 'ro', 'in', 'pa', 'mi', 'se', 'no']) {
      const order: string[] = KINDS.map(({ heading }) => heading);
      const others = headings(typed).slice(2);
      const known = others.filter((heading) => order.includes(heading));
      expect(known, typed).toEqual(known.toSorted((a, b) => order.indexOf(a) - order.indexOf(b)));
    }
  });

  it('draws one best row, one heading for each group and no row twice', () => {
    for (const typed of ['th', 'iit', 'water', 'notes', 'india', 'se']) {
      const rows = rowsOf(typed);
      expect(
        rows.filter(({ isBest }) => isBest),
        typed,
      ).toEqual([rows[0]]);
      const groups = rows.map(groupOf).filter((group, at, all) => group !== all[at - 1]);
      expect(new Set(groups).size, typed).toBe(groups.length);
      const names = rows.map((row) => `${row.kind} ${row.title} ${row.href ?? ''}`);
      expect(new Set(names).size, typed).toBe(names.length);
    }
  });

  it('keeps every group short and says how many there are in all', () => {
    const rows = rowsOf('iit bom').concat(rowsOf('india')).concat(rowsOf('in'));
    const institutes = rowsOf('institute').filter(({ of }) => of === 'organizations');
    expect(institutes.length).toBeLessThanOrEqual(6);
    const more = institutes.find((row) => row.more)?.more;
    expect(more?.total).toBeGreaterThan(institutes.length);
    expect(more?.query).toBe('organizations: institute');
    expect(kindCounts(rowsOf('institute'))?.get('organizations')).toBe(more?.total);
    expect(rows.filter((row) => !row.info && !row.of && !row.group)).toEqual([]);
  });

  it('opens an institute with its short name and Enter, also with nothing read from Codeforces before', () => {
    expect(firstRow('iit bombay')).toMatchObject({ title: 'IIT Bombay' });
    expect(firstRow('iit bombay')?.href).toMatch(/^\/ratings\/organization\/\d+$/);
    expect(firstRow('bangladesh')?.href).toBe('/ratings/country/Bangladesh');
  });

  it('says which other name found a row whose title does not hold the text', () => {
    expect(firstRow('ranklist')).toMatchObject({ title: 'Standings', foundBy: 'ranklist' });
    expect(firstRow('standings')?.foundBy).toBeUndefined();
  });

  it('searches one kind only after its name, and lists all of it without a text', () => {
    const found = rowsOf('organizations: iit').filter((row) => !row.info);
    expect(found).toHaveLength(23);
    expect(found.every((row) => row.kind === 'Organization')).toBe(true);
    for (const { id } of KINDS) {
      const rows = rowsOf(`${id}:`).filter((row) => !row.info);
      expect(rows.length, id).toBeGreaterThan(0);
      if (id !== 'people') expect(new Set(rows.map((row) => row.of)), id).toEqual(new Set([id]));
    }
    expect(rowsOf('places: zzzz')[0]).toMatchObject({ info: true });
  });

  it('gives every setting one row with an icon of its own', () => {
    const rows = rowsOf('settings:').filter((row) => row.setting);
    const names = rows.map((row) => row.setting);
    expect(names.length).toBeGreaterThan(40);
    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((name) => name && !hasSettingIcon(name))).toEqual([]);
  });

  it('lists the choices of a setting with the one in use, and narrows them', () => {
    const [width] = rowsOf('reading width');
    expect(width).toMatchObject({ title: 'Reading width', value: 'Comfortable', stay: true });
    const choices = rowsOf('reading width: ');
    expect(choices.filter(({ kept }) => kept).map(({ title }) => title)).toEqual(['Comfortable']);
    expect(choices.every(({ preview }) => preview)).toBe(true);
    const [name = ''] = choices.map(({ title }) => title).filter((title) => title !== 'Comfortable');
    expect(rowsOf(`reading width: ${name}`).map(({ title }) => title)).toEqual([name]);
  });

  it('keeps a word whose end looks like two spellings', () => {
    expect(rowsOf('neowise')[0]?.of).toBe('contests');
  });
});

describe('spelling and keyboard layouts', () => {
  it('counts British and American forms as one word', () => {
    expect(inOneSpelling('color of favorites')).toBe(inOneSpelling('colour of favourites'));
    expect(inOneSpelling('customise')).toBe('customize');
    expect(inOneSpelling('rise and noise')).toBe('rise and noise');
  });

  it('turns keys of the other layout, both ways, and nothing else', () => {
    expect(inOtherLayout('\u0435\u0440\u0443\u044c\u0443')).toBe('theme');
    expect(inOtherLayout('ntvf')).toBe('\u0442\u0435\u043c\u0430');
    expect(inOtherLayout('1900')).toBeNull();
  });

  it('reads a problem letter typed with Russian keys', () => {
    expect(withLatinId('4\u0410')).toBe('4A');
    expect(withLatinId('1900\u0431')).toBe('1900B');
    expect(withLatinId('\u0442\u0435\u043c\u0430')).toBe('\u0442\u0435\u043c\u0430');
  });
});

it('counts every setting under Customize Overclock, and Show all lists them', () => {
  const rows = buildItems('settings', context(HOME));
  const more = rows.find((row) => row.of === 'settings' && row.more)?.more;
  expect(more?.total).toBeGreaterThan(20);
  expect(buildItems(more?.query ?? '', context(HOME)).length).toBeGreaterThan(20);
});
