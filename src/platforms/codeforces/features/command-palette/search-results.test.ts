import { OrganizationIndex, PeopleIndex } from '@/platforms/codeforces/people/people-search';
import type { Person } from '@/platforms/codeforces/people/people-store';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import type { PaletteData, ResultContext } from './palette-data';
import type { PeopleSearch } from './people-rows';
import { searchItems } from './search-results';

function peopleSearch(people: Person[]): PeopleSearch {
  return {
    people: new PeopleIndex(people),
    byHandle: new Map(people.map((p) => [p.handle.toLowerCase(), p])),
    details: new Map(),
    pictures: { tourist_friend: 'data:image/webp;base64,AAAA' },
    organizations: new OrganizationIndex([]),
  };
}

function context(people: PeopleSearch | null = null, live: ResultContext['liveHandles'] = () => []): ResultContext {
  const data: PaletteData = {
    settings: { ...DEFAULT_SETTINGS },
    problems: [
      { key: '4A', contestId: 4, index: 'A', name: 'Watermelon', rating: 800, tags: ['math'], solvedCount: 1 },
      { key: '1310D', contestId: 1310, index: 'D', name: 'Tourism', rating: 2300, tags: [], solvedCount: 1 },
    ],
    contests: {},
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
    notes: [],
    problemsByContest: null,
    people,
  };
  return {
    data,
    handle: '',
    question: null,
    showAll: '',
    showAllResults: () => undefined,
    pageActions: () => [],
    todayPlan: () => null,
    commands: () => [],
    chooseTheme: () => undefined,
    turnOnPeopleSearch: () => undefined,
    liveHandles: live,
  };
}

describe('searchItems', () => {
  beforeEach(() => {
    document.body.innerHTML =
      '<div class="menu-list-container"><form action="/search"><input name="query"></form></div>';
  });

  it('offers a site search, not a profile, for text that matches nothing', () => {
    const items = searchItems(context(peopleSearch([])), 'zzqqxxnotathing');
    expect(items.filter((item) => !item.info).map((item) => item.title)).toEqual([
      'Search Codeforces for \u201czzqqxxnotathing\u201d',
    ]);
    expect(items[0]).toMatchObject({ info: true, title: 'No problem, contest, note or person matches' });
  });

  it('names only what was searched while a part is still on its way (U-23)', () => {
    const noMatch = (change: Partial<PaletteData>, people: PeopleSearch | null, live: [] | null = []) => {
      const base = context(people, () => live);
      Object.assign(base.data, change);
      return searchItems(base, 'zzqqxx').find((item) => item.title.startsWith('No '))?.title;
    };
    expect(noMatch({}, null)).toBe('No problem, contest or note matches');
    expect(noMatch({}, peopleSearch([]), null)).toBe('No problem, contest or note matches');
    expect(noMatch({ contests: null }, peopleSearch([]))).toBe('No problem, note or person matches');
    expect(noMatch({ savedRead: false }, peopleSearch([]))).toBeUndefined();
    expect(noMatch({ problems: null }, peopleSearch([]))).toBeUndefined();
  });

  it('says that the college list is not read yet, only while people search is on', () => {
    const lines = (peopleSearchOn: boolean) => {
      const base = { ...context(peopleSearch([])), handle: 'me' };
      base.data.settings.peopleSearch = peopleSearchOn;
      return searchItems(base, 'zzqqxx').map((item) => item.title);
    };
    expect(lines(true)).toContain('The list of your organization is not read yet');
    expect(lines(false)).not.toContain('The list of your organization is not read yet');
  });

  it('fills and submits the site search form', () => {
    const form = document.querySelector('form');
    const submitted = vi.fn((event: Event) => {
      event.preventDefault();
    });
    form?.addEventListener('submit', submitted);
    searchItems(context(), 'zzqqxxnotathing')
      .find((item) => item.run)
      ?.run?.();
    expect(document.querySelector('input')?.value).toBe('zzqqxxnotathing');
    expect(submitted).toHaveBeenCalledOnce();
  });

  it('offers the profile after the site search for handle-shaped text', () => {
    const titles = searchItems(context(), 'Petr_2')
      .filter((item) => !item.info)
      .map((item) => item.kind);
    expect(titles).toEqual(['Search', 'Profile']);
  });

  it('puts the profile first for @handle', () => {
    expect(searchItems(context(), '@tourist')[0]).toMatchObject({ kind: 'Profile', title: 'tourist' });
  });

  it('lists problem name hits without the no-match rows', () => {
    expect(searchItems(context(), 'watermelon').map((item) => item.kind)).toEqual(['Problem']);
  });

  describe('the offer to turn on people search', () => {
    const offerIn = (query: string, change: Partial<ResultContext> = {}, on = false) => {
      const base = context(peopleSearch([{ handle: 'rohit', name: '', rating: 1, sources: ['top'], visitedAt: 0 }]));
      base.data.settings.peopleSearch = on;
      const items = searchItems({ ...base, handle: 'me', ...change }, query);
      return { items, at: items.findIndex((item) => item.sub === 'Turn on') };
    };

    it('comes last for a name nobody matches, says what it reads, and turns it on when chosen', () => {
      const turnOnPeopleSearch = vi.fn();
      for (const query of ['priya', 'priya sharma']) {
        const { items, at } = offerIn(query, { turnOnPeopleSearch });
        expect(items.slice(0, at).some((item) => !item.info)).toBe(true);
        expect(items).toHaveLength(at + 2);
        expect(items[at + 1]?.note).toContain('up to 30 rating pages');
        items[at]?.run?.();
      }
      expect(turnOnPeopleSearch).toHaveBeenCalledTimes(2);
    });

    it('stays away when it is on, for a signed-out visitor, for a found person and for other searches', () => {
      expect(offerIn('priya', {}, true).at).toBe(-1);
      expect(offerIn('priya', { handle: '' }).at).toBe(-1);
      for (const query of ['rohit', '4A', '1915', 'dp 1600', 'pr']) expect(offerIn(query).at).toBe(-1);
    });

    it('is never the only row to choose', () => {
      document.body.replaceChildren();
      expect(offerIn('priya sharma').at).toBe(-1);
    });
  });

  describe('people', () => {
    const people = peopleSearch([
      { handle: 'tourist', name: 'Gennady Korotkevich', rating: 3408, sources: ['top'], visitedAt: 0 },
      { handle: 'tourist_friend', name: 'Rohit Rao', rating: 1500, sources: ['friend'], visitedAt: 0 },
      { handle: 'coder_tou', name: '', rating: 1200, sources: ['friend'], visitedAt: 0 },
    ]);
    const answer = [
      { handle: 'tourist', rankClass: 'user-legendary', rankTitle: 'Legendary Grandmaster' },
      { handle: 'touch', rankClass: 'user-red', rankTitle: 'Grandmaster' },
      ...[1, 2, 3, 4, 5, 6].map((n) => ({ handle: `tou${String(n)}`, rankClass: 'user-gray', rankTitle: 'Newbie' })),
    ];
    const visible = (items: ReturnType<typeof searchItems>) => items.map((item) => `${item.kind}:${item.title}`);

    it('lists handle prefixes, friends first, before a friend with the text inside, with picture and real name', () => {
      const items = searchItems(context(people), 'tou');
      expect(visible(items).slice(0, 3)).toEqual(['Profile:tourist_friend', 'Profile:tourist', 'Profile:coder_tou']);
      expect(items[0]?.person).toEqual({ name: 'Rohit Rao', rating: 1500, picture: 'data:image/webp;base64,AAAA' });
    });

    it('finds a person by real name', () => {
      expect(visible(searchItems(context(people), 'rohit'))[0]).toBe('Profile:tourist_friend');
    });

    it('shows a loader under everything while Codeforces answers, then up to 5 strangers in its place, and moves no row', () => {
      const waiting = searchItems(
        context(people, () => null),
        'tou',
      );
      const loaderAt = waiting.findIndex((item) => item.loading);
      expect(waiting[loaderAt]).toMatchObject({ info: true, group: 'On Codeforces' });
      expect(waiting.slice(0, loaderAt).some((item) => item.kind === 'Problem')).toBe(true);
      const answered = searchItems(
        context(people, () => answer),
        'tou',
      );
      expect(visible(answered.slice(0, loaderAt))).toEqual(visible(waiting.slice(0, loaderAt)));
      expect(visible(answered.slice(loaderAt))).toEqual([
        'Profile:touch',
        'Profile:tou1',
        'Profile:tou2',
        'Profile:tou3',
        'Profile:tou4',
      ]);
      expect(answered[loaderAt]).toMatchObject({
        sub: 'Grandmaster',
        user: { handle: 'touch', rankClass: 'user-red' },
      });
    });

    it('gives the row of an exact handle from the live answer, never a bare profile row beside it', () => {
      const live = [{ handle: 'Zed_9', rankClass: 'user-cyan', rankTitle: 'Specialist' }];
      const rows = searchItems(
        context(people, () => live),
        'Zed_9',
      ).filter((item) => item.title === 'Zed_9');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ person: { name: '' }, sub: 'Specialist' });
    });

    it('asks Codeforces only for handle-like text of 3 or more characters', () => {
      const asked: string[] = [];
      const ask: ResultContext['liveHandles'] = (text) => {
        asked.push(text);
        return [];
      };
      for (const query of ['to', 'tou', '@Petr', 'edu 171', '1915', 'dp 1600'])
        searchItems(context(people, ask), query);
      expect(asked).toEqual(['tou', 'Petr']);
    });

    it('puts the known person first for @handle instead of a bare profile row', () => {
      const items = searchItems(context(people), '@tourist');
      expect(items[0]).toMatchObject({ kind: 'Profile', title: 'tourist', person: { rating: 3408 } });
      expect(items.filter((item) => item.title === 'tourist')).toHaveLength(1);
    });
  });
});
