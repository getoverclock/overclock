import type { FriendCard } from '@/platforms/codeforces/people/friend-cards';

import {
  arrangeFriends,
  type Arrangement,
  cornersOf,
  type Friend,
  lastSeenText,
  matchesQuery,
  rankOfTitle,
  rankRange,
  searchTextOf,
} from './model';

const institute = (name: string) => ({ id: name.toLowerCase(), name, logo: null, otherNames: '' });

/** `oc_a, Halden, 2100, Japan, Ada`: a friend whose rank follows from the rating. */
function friend(handle: string, place: number, card: Partial<FriendCard> & { at?: string } = {}): Friend {
  const { at, ...facts } = card;
  const rating = facts.rating ?? 0;
  const title = rating >= 2100 ? 'Master' : rating >= 1600 ? 'Expert' : 'Newbie';
  return {
    handle,
    place,
    rank: rating ? rankOfTitle(`${title} ${handle}`, handle) : null,
    card: { name: '', rating, institute: at ? institute(at) : null, country: '', picture: '', seenAt: 0, ...facts },
  };
}

const FRIENDS = [
  friend('zed', 0, { at: 'Verano', rating: 2150, country: 'Japan', name: 'Zofia', seenAt: 300 }),
  friend('amy', 1, { at: 'Verano', rating: 2200, country: 'Japan', name: 'Élodie', seenAt: 100 }),
  friend('Bob', 2, { at: 'Kestrel', rating: 1700, country: 'Poland', seenAt: 200 }),
  friend('cat', 3, { at: 'Kestrel', rating: 1650, country: 'Poland', name: 'Cara' }),
  friend('dan', 4, { at: 'Kestrel', rating: 100, name: 'Dan' }),
  friend('eve', 5, { at: 'Orrin', rating: 1900, country: 'France', name: 'Eva' }),
  friend('fay', 6, { at: 'Halden', name: 'Fay' }),
  friend('gus', 7, { rating: 2300, name: 'Gus' }),
  friend('hal', 8, { at: 'Tessel', rating: 1600, country: 'France', name: 'Hal' }),
  friend('ian', 9, { at: 'Marlow', rating: 1690, name: 'Ian' }),
  friend('joy', 10, { at: 'Marlow', rating: 1660, name: 'Joy' }),
];

const arrange = (change: Partial<Arrangement> = {}, friends: readonly Friend[] = FRIENDS) =>
  arrangeFriends(friends, { group: 'none', sort: 'site', isReversed: false, ownInstitute: 'halden', ...change });
const handles = (friends: readonly Friend[]): string => friends.map(({ handle }) => handle).join(' ');
const outline = (change: Partial<Arrangement>): string[] =>
  (arrange(change).groups ?? []).map(({ title, friends }) => `${title}: ${handles(friends)}`);

describe('groups of friends', () => {
  it('puts your institute first, then the largest, then the best average, then single ones and none', () => {
    expect(outline({ group: 'institute' })).toEqual([
      'Halden: fay',
      'Kestrel: Bob cat dan',
      'Verano: zed amy',
      'Marlow: ian joy',
      'Other organizations: eve hal',
      'No organization: gus',
    ]);
    const groups = arrange({ group: 'institute' }).groups ?? [];
    expect(groups.filter(({ isOwn }) => isOwn).map(({ title }) => title)).toEqual(['Halden']);
    expect(groups.filter(({ isMixed }) => isMixed).map(({ title }) => title)).toEqual(['Other organizations']);
  });

  it('puts ranks from high to low with unrated people last, whatever the sort is', () => {
    for (const isReversed of [false, true])
      expect(outline({ group: 'rank', sort: 'rating', isReversed }).map((line) => line.split(':')[0])).toEqual([
        'Master',
        'Expert',
        'Newbie',
        'Unrated',
      ]);
  });

  it('puts countries by their count and people without one last', () => {
    expect(outline({ group: 'country' })).toEqual([
      'Japan: zed amy',
      'France: eve hal',
      'Poland: Bob cat',
      'No country: dan fay gus ian joy',
    ]);
  });

  it('sorts inside a group only', () => {
    expect(outline({ group: 'institute', sort: 'rating' })[2]).toBe('Verano: amy zed');
    expect(outline({ group: 'institute', sort: 'rating', isReversed: true })[2]).toBe('Verano: zed amy');
  });

  it('has no group by institute before an answer, and groups by rank without one', () => {
    const bare = FRIENDS.map((entry) => ({ ...entry, card: null }));
    expect(arrange({ group: 'institute' }, bare).groups).toBeNull();
    expect(arrange({ group: 'country' }, bare).groups).toBeNull();
    expect(arrange({ group: 'rank' }, bare).groups).toHaveLength(4);
  });
});

describe('sorts of friends', () => {
  it('keeps the order of Codeforces, and reverses it', () => {
    expect(handles(arrange().friends)).toBe('zed amy Bob cat dan eve fay gus hal ian joy');
    expect(handles(arrange({ isReversed: true }).friends)).toBe('joy ian hal gus fay eve dan cat Bob amy zed');
  });

  it('keeps people without the fact last in both directions', () => {
    const people = FRIENDS.slice(0, 4);
    expect(handles(arrange({ sort: 'name' }, people).friends)).toBe('cat amy zed Bob');
    expect(handles(arrange({ sort: 'name', isReversed: true }, people).friends)).toBe('zed amy cat Bob');
    expect(handles(arrange({ sort: 'seen' }, people).friends)).toBe('zed Bob amy cat');
    expect(handles(arrange({ sort: 'rating' }).friends).endsWith('fay')).toBe(true);
    expect(handles(arrange({ sort: 'rating', isReversed: true }).friends).endsWith('fay')).toBe(true);
    expect(handles(arrange({ sort: 'handle' }, people).friends)).toBe('amy Bob cat zed');
  });
});

describe('the texts of the friends page', () => {
  it('finds words in any order, without accents, in the handle, name, institute and country', () => {
    const text = searchTextOf(FRIENDS[1] ?? friend('x', 0));
    for (const query of ['amy', 'ELODIE', 'japan verano', 'elo jap']) expect(matchesQuery(text, query)).toBe(true);
    expect(matchesQuery(text, 'amy poland')).toBe(false);
  });

  it('reads the rank of a handle link, also when the handle holds a rank name', () => {
    expect(rankOfTitle('Candidate Master master_ada', 'master_ada')?.title).toBe('Candidate Master');
    expect(rankOfTitle('Unrated, ada', 'ada')).toBeNull();
    expect(rankOfTitle('Tourist ada', 'ada')?.title).toBe('Legendary Grandmaster');
  });

  it('names the ratings of a rank', () => {
    expect(rankRange(rankOfTitle('Newbie a', 'a'))).toBe('under 1200');
    expect(rankRange(rankOfTitle('Expert a', 'a'))).toBe('1600 to 1899');
    expect(rankRange(rankOfTitle('Legendary Grandmaster a', 'a'))).toBe('3000 and up');
  });

  it('says when a friend was last seen', () => {
    const now = Date.UTC(2026, 11, 22, 12);
    const daysAgo = (days: number): string => lastSeenText(now / 1000 - days * 86_400, now);
    expect([0, 3, 21, 210, 800].map(daysAgo)).toEqual(['today', '3 d ago', '3 wk ago', '7 mo ago', '2 y ago']);
    expect(lastSeenText(0, now)).toBe('');
  });

  it('rounds the corner cells of a box', () => {
    const corners = [0, 1, 2, 3, 4].map((index) => cornersOf(index, 5, 2, false));
    expect(corners).toEqual(['top-left', 'top-right', '', '', 'bottom-left']);
    expect(cornersOf(0, 1, 1, true)).toBe('bottom-left bottom-right');
  });
});
