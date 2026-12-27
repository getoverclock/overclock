import type { PlaceScope } from './place-scope';
import type { ListPage, ListPerson } from './rank-bands';

export type PlaceBoxName = 'you' | 'map' | 'friends' | 'nearby' | 'cities' | 'ranks' | 'family';

/** The boxes of the sidebar in their order. On a place that is not the user's, friends come before everything. */
export function placeBoxOrder(kind: PlaceScope['kind'], isOwn: boolean): readonly PlaceBoxName[] {
  switch (kind) {
    case 'world':
      return ['friends', 'ranks'];
    case 'friends':
      return ['you', 'ranks'];
    case 'country':
      return isOwn ? ['you', 'map', 'cities', 'friends', 'ranks'] : ['friends', 'map', 'cities', 'ranks'];
    case 'city':
      return isOwn ? ['you', 'map', 'nearby', 'friends', 'ranks'] : ['friends', 'map', 'nearby', 'ranks'];
    case 'organization':
      // The last three wait for the list of organizations on a first visit, and a late box goes under the others.
      return isOwn
        ? ['you', 'friends', 'ranks', 'map', 'nearby', 'family']
        : ['friends', 'ranks', 'map', 'nearby', 'family'];
  }
}

export interface ListFacts extends ListPage {
  /** The list holds only people with a contest in the last 6 months. */
  readonly activeOnly: boolean;
}

export type PlacedPerson = ListPerson & { readonly place: number };
const isPlaced = (person: ListPerson): person is PlacedPerson => person.place !== null;

/** How many people have a place in the whole list; null while this page does not hold the end of the places. */
function placesOf(people: readonly ListPerson[], { page, pages }: ListPage): number | null {
  const last = people.findLast(isPlaced);
  if (!last) return null;
  return page === pages || people.at(-1)?.place === null ? last.place : null;
}

export type YourPlace =
  | {
      readonly state: 'here';
      readonly person: PlacedPerson;
      /** How many people have a place in the whole list; null when the page does not say. */
      readonly of: number | null;
      /** The list also holds people without a place, so `of` counts the active ones. */
      readonly ofActive: boolean;
      /** The nearest person over the user with a higher rating, when that row is on the page. */
      readonly next: { readonly person: PlacedPerson; readonly points: number } | null;
    }
  | { readonly state: 'unranked'; readonly person: ListPerson }
  | { readonly state: 'elsewhere' }
  | { readonly state: 'missing'; readonly why: string };

/** What the box "Your place" says about `handle` in the list of an own place. */
export function yourPlace(people: readonly ListPerson[], handle: string, list: ListFacts): YourPlace {
  const at = people.findIndex((person) => person.handle.toLowerCase() === handle.toLowerCase());
  const person = people[at];
  if (!person) {
    if (list.pages > 1) return { state: 'elsewhere' };
    return {
      state: 'missing',
      why: list.activeOnly ? 'It holds people active in the last 6 months' : 'It holds people who have a rating',
    };
  }
  if (!isPlaced(person)) return { state: 'unranked', person };
  const above = people
    .slice(0, at)
    .filter(isPlaced)
    .findLast(({ rating }) => rating > person.rating);
  return {
    state: 'here',
    person,
    of: placesOf(people, list),
    ofActive: people.at(-1)?.place === null,
    next: above ? { person: above, points: above.rating - person.rating } : null,
  };
}

/** The friends among the people of the page, in the order of the page, without the user. */
export function friendsOnPage(
  people: readonly ListPerson[],
  isFriend: (handle: string) => boolean,
  handle: string,
): ListPerson[] {
  return people.filter(
    (person) => person.handle.toLowerCase() !== handle.toLowerCase() && person.handle !== '' && isFriend(person.handle),
  );
}
