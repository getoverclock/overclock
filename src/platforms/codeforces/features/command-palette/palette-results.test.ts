import { onPageEvent } from '@/platforms/codeforces/page-events';
import { OrganizationIndex, PeopleIndex } from '@/platforms/codeforces/people/people-search';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';

import { commands } from './commands';
import { pageActions } from './page-actions';
import { pageRows } from './page-rows';
import type { PaletteData, ResultContext } from './palette-data';
import { groupOf, type PaletteItem, renderItems } from './palette-list';
import { type PageContext, parsePageContext } from './palette-query';
import { buildItems } from './palette-results';
import { buildTodayPlan } from './today-plan';
import { upsolveQueue } from './upsolve-queue';

const PROBLEM_PAGE = parsePageContext('/problemset/problem/4/A');
const OTHER_PAGE = parsePageContext('/ratings');

const problem = (key: string, name: string, rating = 1200, solvedCount = 1000) => ({
  key,
  contestId: Number.parseInt(key, 10),
  index: key.replace(/\d+/, ''),
  name,
  rating,
  tags: ['math'],
  solvedCount,
});

const PROBLEMS = [
  problem('1925B', 'A Balanced Problemset?'),
  problem('100A', 'Zen Garden'),
  problem('101A', 'Friends and Presents'),
  problem('102A', 'Hide and Seek'),
  problem('103A', 'Running for Gym'),
  problem('104A', 'Timer of the King'),
];

const progress = (key: string, name: string, rating: number, lastAt: number): ProblemProgress => ({
  ...problem(key, name, rating),
  problemsetName: undefined,
  solvedAt: 0,
  tries: 2,
  triesBeforeAc: 2,
  lastAt,
  contestSolve: false,
  lastVerdict: 'WRONG_ANSWER',
});

type Change = Omit<Partial<PaletteData>, 'settings'> & { readonly settings?: Partial<Settings> };

function context(page: PageContext, { settings, ...change }: Change = {}): ResultContext {
  const data: PaletteData = {
    settings: { ...DEFAULT_SETTINGS, ...settings },
    problems: PROBLEMS,
    contests: {},
    upcoming: [],
    submissions: 'ready',
    solved: new Set<string>(),
    tried: new Set<string>(),
    upsolve: [],
    touched: new Set<number>(),
    rating: 1500,
    savedRead: true,
    ownRating: 1500,
    ability: null,
    lastFail: null,
    todayEntries: null,
    recent: [],
    notes: [],
    problemsByContest: null,
    people: {
      people: new PeopleIndex([]),
      byHandle: new Map(),
      details: new Map(),
      pictures: {},
      organizations: new OrganizationIndex([]),
    },
    ...change,
  };
  return {
    data,
    handle: 'me',
    question: null,
    showAll: '',
    showAllResults: () => undefined,
    pageActions: () => pageActions({ page, lastFail: null, editorialHref: null, stepProblem: () => undefined }),
    todayPlan: () =>
      data.ability && data.problems
        ? buildTodayPlan({
            ability: data.ability,
            problems: data.problems,
            savedEntries: data.todayEntries,
            upsolve: data.upsolve,
            solved: data.solved,
            tried: data.tried,
            hideTags: data.settings.hideTags,
            date: new Date('2026-12-22T10:00:00Z'),
          })
        : null,
    commands: () =>
      commands({
        settings: data.settings,
        handle: 'me',
        rating: data.rating,
        problems: data.problems,
        solved: data.solved,
        openThemes: () => undefined,
      }),
    chooseTheme: () => undefined,
    turnOnPeopleSearch: () => undefined,
    liveHandles: () => [],
  };
}

const titles = (items: readonly PaletteItem[]): string[] => items.filter((i) => !i.info).map((i) => i.title);
const search = (query: string, page = PROBLEM_PAGE): string[] => titles(buildItems(query, context(page)));

describe('pages by name (U-73)', () => {
  it.each([
    ['problemset', 'Problemset'],
    ['Problemset', 'Problemset'],
    ['problems', 'Problemset'],
    ['probl', 'Problemset'],
    ['friends', 'Friends'],
    ['gym', 'Gym'],
    ['contests', 'Contests'],
    ['my profile', 'My profile'],
    ['profile', 'My profile'],
    ['my sub', 'My submissions'],
    ['codeforces settings', 'Codeforces account settings'],
  ])('puts the page first for %s', (query, title) => {
    expect(search(query, OTHER_PAGE)[0]).toBe(title);
  });

  it('keeps the page first on a problem page and still lists the problem that holds the word', () => {
    expect(search('problemset')[0]).toBe('Problemset');
    expect(search('problemset')).toContain('A Balanced Problemset?');
    expect(search('friends')).toContain('Friends and Presents');
  });

  it('shows a heading once, whatever the text', () => {
    for (const query of ['problemset', 'zen', 'sub', 'friends', 'sound', 'contest', '>', '>contest', '> s']) {
      const groups = buildItems(query, context(PROBLEM_PAGE)).map(groupOf);
      const runs = groups.filter((group, i) => group !== groups[i - 1]);
      expect(new Set(runs).size, query).toBe(runs.length);
    }
  });

  it('keeps the pages found only by typing out of the empty palette', () => {
    expect(search('', OTHER_PAGE)).toEqual([
      'Next contest',
      'My profile',
      'My submissions',
      'Problemset',
      'Contests',
      'Friends',
    ]);
  });
});

describe('page actions by name (U-74)', () => {
  it.each([
    ['zen mode', 'Zen mode'],
    ['full screen', 'Toggle full screen'],
    ['fullscreen', 'Toggle full screen'],
    ['run samples', 'Run samples'],
    ['samples', 'Run samples'],
    ['submit', 'Write and submit'],
    ['copy sample', 'Copy sample input'],
    ['next', 'Next problem'],
    ['prev', 'Previous problem'],
    ['previous problem', 'Previous problem'],
  ])('finds the action for %s with and without ">"', (words, title) => {
    document.body.innerHTML =
      '<div class="sample-test"><div class="input"><div class="input-output-copier"></div></div></div>';
    expect(search(words)[0]).toBe(title);
    expect(search(`>${words}`)[0]).toBe(title);
    expect(search(`> ${words}`)[0]).toBe(title);
  });

  it('puts an action that cannot be undone at once under its list, unless its full name is typed', () => {
    expect(search('clear').slice(0, 2)).toEqual(['Commands for \u201cclear\u201d', 'Clear Overclock cache']);
    expect(search('clear overclock cache')[0]).toBe('Clear Overclock cache');
    expect(search('zen')[0]).toBe('Zen mode');
  });

  it('offers Zen once on a problem page and as a setting elsewhere', () => {
    expect(search('>zen').filter((title) => title.startsWith('Zen mode'))).toEqual(['Zen mode']);
    expect(search('>zen', OTHER_PAGE)[0]).toBe('Zen mode on problem pages: off');
  });

  it('saves the problem as a favourite when the page has its Save button', () => {
    expect(search('>favourite')).not.toContain('Save this problem');
    document.body.innerHTML = '<button class="oc-favourite"></button>';
    expect(search('>favourite')[0]).toBe('Save this problem');
    document.body.innerHTML = '<button class="oc-favourite" data-oc-saved></button>';
    expect(search('save')[0]).toBe('Remove from favourites');
  });

  it("presses Codeforces' own Copy button of each sample", () => {
    const button = '<div class="input"><div class="input-output-copier"></div></div>';
    document.body.innerHTML = `<div class="sample-test">${button}${button}</div>`;
    const pressed = vi.fn();
    document.querySelectorAll('.input-output-copier')[1]?.addEventListener('click', pressed);
    const rows = buildItems('>copy sample', context(PROBLEM_PAGE)).filter((row) => row.kind === 'This problem');
    expect(titles(rows)).toEqual(['Copy sample 1 input', 'Copy sample 2 input']);
    rows[1]?.run?.();
    expect(pressed).toHaveBeenCalledOnce();
  });
});

describe('settings by name (U-25)', () => {
  it.each([
    ['>timer', 'Practice timer: on'],
    ['>dark', 'Dark themes…'],
    ['dark', 'Dark themes…'],
    ['settings', 'Customize Overclock'],
    ['>mute', 'Sounds: off'],
    ['>hover cards', 'Previews on links: on'],
    ['>friend marks', 'Star beside friends: on'],
  ])('puts the best match first for %s', (query, title) => {
    expect(search(query)[0]).toBe(title);
  });

  it('puts a setting first for a name of it, and the problem right after', () => {
    expect(search('timer').slice(0, 2)).toEqual(['Practice timer: on', 'Timer of the King']);
    expect(search('hide')[0]).toBe('Hide and Seek');
  });

  it('offers Customize Overclock for a command nobody knows', () => {
    const opened = vi.fn();
    const stop = onPageEvent('oc-open-settings', opened);
    const items = buildItems('>qqqq', context(PROBLEM_PAGE));
    expect(titles(items)).toEqual(['Open Customize Overclock']);
    items.find((item) => item.run)?.run?.();
    stop();
    expect(opened).toHaveBeenCalledOnce();
  });
});

describe('the upsolve queue and the plan while submissions load (U-27)', () => {
  const text = (query: string, change: Change) =>
    buildItems(query, context(OTHER_PAGE, change))
      .map((item) => `${item.title}${item.note ?? ''}`)
      .join(' | ');

  it.each(['u', 't'])('says for %s that it loads, and never a number, before the read is done', (query) => {
    const items = buildItems(query, context(OTHER_PAGE, { submissions: 'reading' }));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: 'Loading your submissions…', loading: true, info: true });
  });

  it.each(['u', 't'])('links to the profile for %s when no page loaded them lately', (query) => {
    expect(text(query, { submissions: 'none' })).not.toMatch(/\b0\b/);
    expect(titles(buildItems(query, context(OTHER_PAGE, { submissions: 'none' })))).toHaveLength(1);
  });

  it('says there is nothing to upsolve only after a read', () => {
    expect(text('u', {})).toBe('Nothing to upsolve: every problem you tried is accepted');
  });

  it("counts what the profile's Upsolve queue counts: its rating range, unrated ones by its switch", () => {
    const tried = [
      progress('1A', 'In range', 1200, 1),
      progress('2A', 'Too hard', 3000, 2),
      progress('3A', 'Unrated', 0, 3),
      { ...progress('4A', 'Solved', 1200, 4), solvedAt: 5 },
    ];
    const names = (settings: Partial<Settings>) =>
      upsolveQueue(tried, { ...DEFAULT_SETTINGS, ...settings }).map((p) => p.name);
    expect(names({ maxRating: 2000 })).toEqual(['In range']);
    expect(names({ showUnrated: true })).toEqual(['In range', 'Too hard', 'Unrated']);
  });
});

describe('hidden ratings and tags', () => {
  const ability: PaletteData['ability'] = {
    m: 1500,
    v: 2500,
    tl: Date.now() / 1000,
    speed: { a: 3, b: 0.1, sigma: 0.5, n: 40, tags: {} },
  };
  const upsolve = [
    progress('201A', 'Alpha', 3000, 10),
    progress('202A', 'Beta', 1500, 20),
    progress('203A', 'Gamma', 2200, 30),
  ];
  const rated = [
    problem('301B', 'Delta', 2000, 10),
    problem('302B', 'Epsilon', 1100, 30),
    problem('303B', 'Zeta', 1500, 20),
  ];
  const change = {
    problems: rated,
    upsolve,
    ability,
    todayEntries: [
      ['301B', 'stretch'],
      ['302B', 'at your level'],
      ['303B', 'math, your slowest topic'],
    ] as const,
    contests: Object.fromEntries(
      [301, 302, 303].map((id) => [id, [7200, id, `Codeforces Round ${String(id)} (Div. 2)`, 1] as const]),
    ),
    recent: rated.map((p) => ({ href: `/problemset/problem/${p.contestId}/B`, title: p.name, rating: p.rating, t: 1 })),
    notes: [{ key: '301B', text: 'think of a tree', t: 1, name: '' }],
  };
  const QUERIES = ['', 'delta', '301B', '301', 'math', 'u', 't', 'b', 'slot b', 'v', 'v all', 'think of', '>random'];

  const drawn = (query: string, settings: Partial<Settings>): string => {
    const list = renderItems({
      items: buildItems(query, context(OTHER_PAGE, { ...change, settings })),
      active: 0,
      settings: { ...DEFAULT_SETTINGS, ...settings },
      onHover: () => undefined,
      onChoose: () => undefined,
    });
    return list.map((row) => row.outerHTML).join('\n');
  };

  it.each(['hidden', 'color'] as const)('keeps every rating out of every kind of row in the mode %s', (mode) => {
    for (const query of QUERIES) {
      const html = drawn(query, { ratingDisplay: mode, solveChance: true });
      for (const rating of [3000, 2200, 2000, 1500, 1100]) expect(html, query).not.toMatch(new RegExp(`>${rating}\\b`));
      expect(html, query).not.toMatch(/% chance|target \d|about \d+ min|expect \d|stretch|at your level|\d+ to \d+/);
    }
    expect(drawn('u', { ratingDisplay: 'shown' })).toContain('>2200<');
  });

  it('does not change the order of any list with the ratings', () => {
    const order = (query: string, ratings: readonly number[]) => {
      const swap = <T>(list: readonly T[]) => list.map((p, i) => ({ ...p, rating: ratings[i] ?? 0 }));
      const items = buildItems(
        query,
        context(OTHER_PAGE, {
          ...change,
          problems: swap(rated),
          upsolve: swap(upsolve),
          recent: swap(change.recent),
          settings: { ratingDisplay: 'hidden' },
        }),
      );
      return items.filter((item) => item.rating !== undefined).map((item) => item.title);
    };
    for (const query of ['', 'math', 'u', 't', 'b'])
      expect(order(query, [800, 1500, 3000]), query).toEqual(order(query, [3000, 1500, 800]));
    expect(order('u', [800, 1500, 3000])).toEqual(['Gamma', 'Beta', 'Alpha']);
  });

  it('finds a typed rating as its whole level in Colour, and by nothing in Hidden, and says why', () => {
    const list = [
      problem('301A', 'Low expert', 1600),
      problem('302A', 'High expert', 1800),
      problem('303A', 'Specialist', 1500),
      problem('304A', 'Candidate', 1900),
    ];
    const found = (query: string, ratingDisplay: Settings['ratingDisplay']) => {
      const items = buildItems(query, context(OTHER_PAGE, { problems: list, settings: { ratingDisplay } }));
      return {
        names: items.filter((item) => item.kind === 'Problem').map((item) => item.title),
        notes: items.flatMap((item) => (item.kind === 'Filter' && item.note ? [item.note] : [])),
        links: items.flatMap((item) => (item.kind === 'Problemset' ? [item.sub] : [])),
      };
    };
    expect(found('math 1600', 'shown')).toEqual({ names: ['Low expert'], notes: [], links: ['math,1600-1600'] });
    const whole = 'Ratings show as colours, so a number finds its whole level.';
    for (const query of ['math 1600', 'math 1700', 'math 1700-1800'])
      expect(found(query, 'color'), query).toEqual({
        names: ['Low expert', 'High expert'],
        notes: [whole],
        links: ['math,1600-1800'],
      });
    expect(found('1600', 'color').names).toEqual(['Low expert', 'High expert']);
    const hidden = (rating: string) => [`Ratings are hidden, so the rating ${rating} is not searched.`];
    expect(found('math 1600', 'hidden')).toEqual({
      names: list.map((p) => p.name),
      notes: hidden('1600'),
      links: ['math'],
    });
    expect(found('1600', 'hidden')).toEqual({ names: [], notes: hidden('1600'), links: [] });
    expect(found('1600-1800', 'hidden')).toEqual({ names: [], notes: hidden('1600 to 1800'), links: [] });
  });

  it('picks a random problem from whole levels in Colour and from every problem in Hidden', () => {
    const list = [1300, 1400, 1600, 1700, 1800, 1900, 2400, 0].map((rating, i) =>
      problem(`${String(1300 + i)}A`, String(rating), rating),
    );
    const picks = (ratingDisplay: Settings['ratingDisplay']) => {
      const page = { href: '', pathname: '/' };
      vi.stubGlobal('location', page);
      const row = context(OTHER_PAGE, { problems: list, rating: 1500, settings: { ratingDisplay } })
        .commands()
        .find((item) => item.title.startsWith('Random unsolved problem'));
      const ratings = list.map((_, i) => {
        vi.spyOn(Math, 'random').mockReturnValue(i / list.length);
        row?.run?.();
        return list.find((p) => page.href.includes(`/${String(p.contestId)}/`))?.rating ?? -1;
      });
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      return { title: row?.title, sub: row?.sub, ratings: [...new Set(ratings)] };
    };
    expect(picks('shown')).toEqual({
      title: 'Random unsolved problem near my level',
      sub: '1400 to 1700',
      ratings: [1400, 1600, 1700],
    });
    expect(picks('color')).toEqual({
      title: 'Random unsolved problem near my level',
      sub: '',
      ratings: [1400, 1600, 1700, 1800],
    });
    expect(picks('hidden')).toEqual({
      title: 'Random unsolved problem',
      sub: '',
      ratings: list.map((p) => p.rating),
    });
  });

  it('keeps the rating range of the profile out of the Upsolve queue in Hidden, and widens it in Colour', () => {
    const tried = [1500, 1600, 1800, 1900].map((rating, i) => progress(`${String(i + 1)}A`, String(rating), rating, i));
    const names = (ratingDisplay: Settings['ratingDisplay']) =>
      upsolveQueue(tried, { ...DEFAULT_SETTINGS, ratingDisplay, minRating: 1700, maxRating: 1700 }).map((p) => p.name);
    expect(names('shown')).toEqual([]);
    expect(names('color')).toEqual(['1600', '1800']);
    expect(names('hidden')).toEqual(['1500', '1600', '1800', '1900']);
  });

  it('orders virtual rounds by date, not by how their problems fit, unless ratings show', () => {
    const round = (id: number, ratings: number[]) =>
      ratings.map((rating, i) => ({ ...problem(`${String(id)}${'ABCD'[i] ?? ''}`, 'P', rating), contestId: id }));
    const order = (ratingDisplay: Settings['ratingDisplay']) =>
      titles(
        buildItems(
          'v',
          context(OTHER_PAGE, {
            ...change,
            problems: [...round(301, [1300, 1400, 1600, 1700]), ...round(303, [3000, 3100, 3200, 3300])],
            settings: { ratingDisplay },
          }),
        ),
      ).map((title) => title.slice(17, 20));
    expect(order('shown')).toEqual(['301', '303']);
    expect(order('color')).toEqual(['303', '302', '301']);
    expect(order('hidden')).toEqual(['303', '302', '301']);
  });

  it('shows the tags of a solved problem only when the user reveals after a solve', () => {
    const tagged = [{ ...problem('301B', 'Delta'), tags: ['math', 'trees'] }];
    const tags = (revealAfterSolve: boolean) =>
      buildItems(
        'math',
        context(OTHER_PAGE, {
          problems: tagged,
          solved: new Set(['301B']),
          settings: { hideTags: true, revealAfterSolve },
        }),
      ).find((item) => item.title === 'Delta')?.tags;
    expect(tags(true)).toEqual(['trees']);
    expect(tags(false)).toBeUndefined();
  });

  it.each([
    ['shown', { ratingDisplay: 'hidden' }, 'Problem ratings: Shown'],
    ['its colour', { ratingDisplay: 'hidden' }, 'Problem ratings: Colour'],
    ['shown from the colour', { ratingDisplay: 'color' }, 'Problem ratings: Shown'],
    ['tags', { hideTags: true }, 'Hide problem tags: on'],
    ['after a solve', { hideTags: true, revealAfterSolve: false }, 'Show spoilers after solving: off'],
  ] as const)('asks before a command reveals: %s', (_name, settings, title) => {
    const row = context(OTHER_PAGE, { settings })
      .commands()
      .find((item) => item.title === title);
    expect(row?.asks).toBeDefined();
  });

  it('asks before the rule of a running virtual contest goes, and says when a saved mode starts to count', () => {
    const run = (ratingsHeld: boolean) =>
      commands({
        settings: { ...DEFAULT_SETTINGS, hideRatingsInVirtual: true },
        ratingsHeld,
        handle: 'me',
        rating: 1500,
        problems: [],
        solved: new Set(),
        openThemes: () => undefined,
      });
    const rule = (ratingsHeld: boolean) => run(ratingsHeld).find((item) => item.setting === 'hideRatingsInVirtual');
    expect(rule(true)?.asks?.question).toBe('Show ratings during your virtual contest?');
    expect(rule(false)?.asks).toBeUndefined();
    const random = run(true).find((item) => item.title.startsWith('Random unsolved problem'));
    expect(random).toMatchObject({ title: 'Random unsolved problem', sub: '' });
  });

  it('hides at once', () => {
    const asking = context(OTHER_PAGE)
      .commands()
      .filter((item) => item.asks);
    expect(asking).toEqual([]);
    const fromColor = context(OTHER_PAGE, { settings: { ratingDisplay: 'color' } }).commands();
    expect(fromColor.find((item) => item.title === 'Problem ratings: Hidden')?.asks).toBeUndefined();
  });
});

describe('the shortcut list (U-26)', () => {
  const rows = buildItems('?', context(OTHER_PAGE));

  it('groups the keys by the page they work on and lists every "g" key', () => {
    const second = rows.filter((row) => row.keys?.[0] === 'g').map((row) => row.keys?.[1]);
    expect(second.toSorted((a = '', b = '') => a.localeCompare(b))).toEqual([
      'a',
      'c',
      'e',
      'f',
      'm',
      'n',
      'o',
      'p',
      'r',
      's',
      'u',
    ]);
    expect(rows.find((row) => row.keys?.join('') === 'gc')).toMatchObject({ kind: 'Contest and problem pages' });
  });

  it.each(['/ratings', '/contest/4', '/contest/4/problem/A'])('gives no two rows of %s the same keys', (path) => {
    const at = context(parsePageContext(path));
    const found = [...at.pageActions(), ...at.commands(), ...pageRows('me')];
    const sequences = (list: readonly PaletteItem[]) => list.flatMap((row) => row.keys?.join(' ').toLowerCase() ?? []);
    const repeated = (keys: readonly string[]) => keys.filter((key, i) => keys.indexOf(key) !== i);
    expect(sequences(found).length).toBeGreaterThan(3);
    expect(repeated(sequences(found))).toEqual([]);
    expect(repeated(sequences(rows.filter((row) => row.kind !== 'In this palette')))).toEqual([]);
  });

  it('uses no private words', () => {
    expect(rows.map((row) => row.title).join(' ')).not.toMatch(/models|slot trainer|inbox/i);
  });
});
