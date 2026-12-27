import type { FriendCard, FriendInstitute } from '@/platforms/codeforces/people/friend-cards';
import { GRAPH_RANKS, type GraphRank } from '@/platforms/codeforces/rating-graph/model';
import type { Settings } from '@/settings/settings';

export type Grouping = Settings['friendsGroup'];
export type Sorting = Settings['friendsSort'];

export interface Friend {
  readonly handle: string;
  /** The place in Codeforces' own list, from 0. */
  readonly place: number;
  /** The rank Codeforces prints on the handle; null for an unrated person. */
  readonly rank: GraphRank | null;
  /** Null until Codeforces answered. */
  readonly card: FriendCard | null;
}

export type GroupMark =
  | { readonly kind: 'institute'; readonly institute: FriendInstitute }
  | { readonly kind: 'rank'; readonly rank: GraphRank | null }
  | { readonly kind: 'country'; readonly country: string }
  | { readonly kind: 'plain'; readonly of: 'institute' | 'country' };

export interface FriendGroup {
  /** Stays the same between visits: closed groups are stored by it. */
  readonly key: string;
  readonly title: string;
  readonly mark: GroupMark;
  readonly isOwn: boolean;
  /** True for the people of many organizations under one title, who each show their own. */
  readonly isMixed: boolean;
  readonly friends: readonly Friend[];
}

export interface Arrangement {
  readonly group: Grouping;
  readonly sort: Sorting;
  readonly isReversed: boolean;
  /** The institute of the signed-in person. */
  readonly ownInstitute: string | null;
}

/** From 4000 points Codeforces writes this title. It is a part of the rank Legendary Grandmaster. */
const TITLE_ABOVE_ALL_RANKS = 'tourist';

/** The rank in the title of a handle link ("Candidate Master someone"); null for "Unrated, someone". */
export function rankOfTitle(title: string, handle: string): GraphRank | null {
  const name = (title.endsWith(handle) ? title.slice(0, -handle.length) : title).trim().toLowerCase();
  if (name === TITLE_ABOVE_ALL_RANKS) return GRAPH_RANKS.at(-1) ?? null;
  return GRAPH_RANKS.find((rank) => rank.title.toLowerCase() === name) ?? null;
}

/** The mean rating of the rated people, rounded; 0 when nobody is rated. */
export function averageRating(friends: readonly Friend[]): number {
  const ratings = friends.flatMap(({ card }) => (card?.rating ? [card.rating] : []));
  return ratings.length > 0 ? Math.round(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) : 0;
}

/** The ratings of a rank in words. */
export function rankRange(rank: GraphRank | null): string {
  if (!rank) return 'no rated contest';
  const next = GRAPH_RANKS[GRAPH_RANKS.indexOf(rank) + 1];
  if (!next) return `${String(rank.min)} and up`;
  return rank.min === 0 ? `under ${String(next.min)}` : `${String(rank.min)} to ${String(next.min - 1)}`;
}

const byText = (a: string, b: string): number => a.localeCompare(b, 'en', { sensitivity: 'base' });

/** What a friend is sorted by; null when it is not known, which sorts last in both directions. */
const SORT_VALUES: Readonly<Record<Sorting, (friend: Friend) => string | number | null>> = {
  site: ({ place }) => place,
  rating: ({ card }) => (card?.rating ? -card.rating : null),
  handle: ({ handle }) => handle,
  name: ({ card }) => (card?.name === '' ? null : (card?.name ?? null)),
  seen: ({ card }) => (card?.seenAt ? -card.seenAt : null),
};

export function sortFriends(friends: readonly Friend[], sort: Sorting, isReversed: boolean): Friend[] {
  const valueOf = SORT_VALUES[sort];
  const direction = isReversed ? -1 : 1;
  return friends
    .map((friend) => ({ friend, value: valueOf(friend) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null)
        return Number(a.value === null) - Number(b.value === null) || a.friend.place - b.friend.place;
      const order = typeof a.value === 'string' ? byText(a.value, String(b.value)) : a.value - Number(b.value);
      return order * direction || a.friend.place - b.friend.place;
    })
    .map(({ friend }) => friend);
}

/** True when `group` needs what Codeforces answers. The rank of a friend is in the page itself. */
export const needsCards = (group: Grouping): boolean => group === 'institute' || group === 'country';

function collect<K>(friends: readonly Friend[], keyOf: (friend: Friend) => K): Map<K, Friend[]> {
  const groups = new Map<K, Friend[]>();
  for (const friend of friends) {
    const key = keyOf(friend);
    const group = groups.get(key);
    if (group) group.push(friend);
    else groups.set(key, [friend]);
  }
  return groups;
}

/** The group of the friends that share nothing, which is absent when there are none. */
const restGroup = (
  key: 'other' | 'none',
  title: string,
  of: 'institute' | 'country',
  friends: readonly Friend[],
): FriendGroup[] =>
  friends.length > 0
    ? [{ key, title, mark: { kind: 'plain', of }, isOwn: false, isMixed: key === 'other', friends }]
    : [];

const byCountThenAverage = (a: readonly Friend[], b: readonly Friend[]): number =>
  b.length - a.length || averageRating(b) - averageRating(a);

function byInstitute(friends: readonly Friend[], ownInstitute: string | null): FriendGroup[] {
  const groups = collect(friends, ({ card }) => card?.institute?.id ?? null);
  const none = groups.get(null) ?? [];
  groups.delete(null);
  // One friend from an institute is no group; the person keeps the institute's mark after the name.
  const isAlone = (id: string | null, { length }: readonly Friend[]): boolean => length < 2 && id !== ownInstitute;
  const alone = new Set([...groups].filter(([id, people]) => isAlone(id, people)).flatMap(([, people]) => people));
  const named = [...groups]
    .filter(([id, people]) => !isAlone(id, people))
    .sort(
      ([idA, a], [idB, b]) => Number(idB === ownInstitute) - Number(idA === ownInstitute) || byCountThenAverage(a, b),
    )
    .flatMap(([id, people]): FriendGroup[] => {
      const institute = people[0]?.card?.institute;
      if (!id || !institute) return [];
      return [
        {
          key: id,
          title: institute.name,
          mark: { kind: 'institute', institute },
          isOwn: id === ownInstitute,
          isMixed: false,
          friends: people,
        },
      ];
    });
  return [
    ...named,
    ...restGroup(
      'other',
      'Other organizations',
      'institute',
      friends.filter((friend) => alone.has(friend)),
    ),
    ...restGroup('none', 'No organization', 'institute', none),
  ];
}

function byRank(friends: readonly Friend[]): FriendGroup[] {
  const groups = collect(friends, ({ rank }) => rank);
  return [...GRAPH_RANKS.toReversed(), null].flatMap((rank) => {
    const people = groups.get(rank);
    if (!people) return [];
    return [
      {
        key: rank?.id ?? 'unrated',
        title: rank?.title ?? 'Unrated',
        mark: { kind: 'rank', rank } as const,
        isOwn: false,
        isMixed: false,
        friends: people,
      },
    ];
  });
}

function byCountry(friends: readonly Friend[]): FriendGroup[] {
  const groups = collect(friends, ({ card }) => card?.country ?? '');
  const none = groups.get('') ?? [];
  groups.delete('');
  return [
    ...[...groups]
      .sort(([nameA, a], [nameB, b]) => byCountThenAverage(a, b) || byText(nameA, nameB))
      .map(([country, people]) => ({
        key: country,
        title: country,
        mark: { kind: 'country', country } as const,
        isOwn: false,
        isMixed: false,
        friends: people,
      })),
    ...restGroup('none', 'No country', 'country', none),
  ];
}

/** The groups in their order, each with its people sorted. Null for one list without titles. */
export function arrangeFriends(
  friends: readonly Friend[],
  { group, sort, isReversed, ownInstitute }: Arrangement,
): { readonly friends: readonly Friend[]; readonly groups: readonly FriendGroup[] | null } {
  const sorted = sortFriends(friends, sort, isReversed);
  // Without an answer every friend would stand under "No organization", which nobody said.
  if (group === 'none' || (needsCards(group) && friends.every(({ card }) => !card)))
    return { friends: sorted, groups: null };
  const groups =
    group === 'rank' ? byRank(sorted) : group === 'country' ? byCountry(sorted) : byInstitute(sorted, ownInstitute);
  return { friends: groups.flatMap((entry) => entry.friends), groups };
}

/** Lower case without accents, so `jose` finds `José`. */
const foldText = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();

/** The text Find looks in: handle, name, institute and country. */
export function searchTextOf({ handle, card }: Friend): string {
  if (!card) return foldText(handle);
  const institute = card.institute ? `${card.institute.name} ${card.institute.otherNames}` : '';
  return foldText(`${handle} ${card.name} ${institute} ${card.country}`);
}

/** Whether every word of `query` is in the text, in any order. */
export function matchesQuery(searchText: string, query: string): boolean {
  return foldText(query)
    .split(/\s+/u)
    .every((word) => searchText.includes(word));
}

const DAY_S = 86_400;

/** "today", "3 d ago", "5 wk ago", "7 mo ago", "2 y ago"; empty when unknown. */
export function lastSeenText(seenAt: number, nowMs: number): string {
  if (!seenAt) return '';
  const days = Math.max(0, Math.floor(nowMs / 1000 / DAY_S) - Math.floor(seenAt / DAY_S));
  if (days === 0) return 'today';
  if (days < 14) return `${String(days)} d ago`;
  if (days < 60) return `${String(Math.round(days / 7))} wk ago`;
  if (days < 730) return `${String(Math.round(days / 30))} mo ago`;
  return `${String(Math.round(days / 365))} y ago`;
}

/** Which corners of the box a cell fills, so that its hover fill keeps the round corners of the box. */
export function cornersOf(index: number, count: number, columns: number, hasHead: boolean): string {
  const lastRow = Math.floor((count - 1) / columns);
  const isLastRow = Math.floor(index / columns) === lastRow;
  const isRight = index % columns === columns - 1;
  const isLeft = index % columns === 0;
  return [
    !hasHead && index === 0 && 'top-left',
    !hasHead && index === columns - 1 && 'top-right',
    isLastRow && isLeft && 'bottom-left',
    isLastRow && isRight && 'bottom-right',
  ]
    .filter(Boolean)
    .join(' ');
}
