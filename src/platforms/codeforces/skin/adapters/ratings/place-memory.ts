import type { LocationOption } from '@/platforms/codeforces/ratings/location-options';

import type { PlaceScope } from './place-scope';

/** The site's own `localStorage`: the tabs, the head and the sidebar are drawn before extension storage can answer. */
const OWN_KEY = 'oc-own-places';
const COUNTRIES_KEY = 'oc-ratings-countries';
const CITIES_KEY = 'oc-ratings-cities';
const PLACES_KEY = 'oc-ratings-places';
const MAX_PLACES = 20;

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The site may block storage; the page then fills its places a moment later on every visit.
  }
}

export interface OwnOrganization {
  /** The id in the address of its rating; the public profile gives only the name. */
  readonly id: string;
  /** The name as the user wrote it. */
  readonly written: string;
  /** The official name when the organization data knows it. */
  readonly name: string;
  readonly shortName: string | null;
  readonly logo: string | null;
}

/** The places in the public profile of the signed-in user. */
export interface OwnPlaces {
  readonly handle: string;
  readonly organization: OwnOrganization | null;
  readonly country: string | null;
  readonly city: string | null;
}

/** The places an earlier page read for `handle`, or null. */
export function savedOwnPlaces(handle: string): OwnPlaces | null {
  const saved = handle ? (read(OWN_KEY) as OwnPlaces | null) : null;
  return saved?.handle === handle.toLowerCase() ? saved : null;
}

export function saveOwnPlaces(places: OwnPlaces): void {
  write(OWN_KEY, places);
}

/** Whether `scope` is a place of the user. Another spelling of the own organization is another list. */
export function isOwnPlace(scope: PlaceScope, own: OwnPlaces | null): boolean {
  if (scope.kind === 'organization') return own?.organization?.id === scope.id;
  if (scope.kind === 'country') return own?.country === scope.country;
  return scope.kind === 'city' && own?.country === scope.country && own.city === scope.city;
}

/** Every country with its people. Only the world list has them: a country page names no other country. */
export function savedCountries(): LocationOption[] {
  const saved = read(COUNTRIES_KEY) as [string, number][] | null;
  return (saved ?? []).map(([name, count]) => ({ value: name, name, count }));
}

export function saveCountries(countries: readonly LocationOption[]): void {
  write(
    COUNTRIES_KEY,
    countries.map(({ value, count }) => [value, count]),
  );
}

const readCities = (): Record<string, string[]> => (read(CITIES_KEY) as Record<string, string[]> | null) ?? {};

/** The cities of `country` that Codeforces is known to have a list for; it sends an unknown name to its home page. */
export function knownCities(country: string): readonly string[] {
  return readCities()[country] ?? [];
}

/** Remembers cities whose names come from Codeforces itself: an open list of a city, or a public profile. */
export function rememberCities(places: Iterable<{ readonly country: string; readonly city: string }>): void {
  const known = readCities();
  let changed = false;
  for (const { country, city } of places) {
    const cities = (known[country] ??= []);
    if (!city || cities.includes(city)) continue;
    cities.push(city);
    changed = true;
  }
  if (changed) write(CITIES_KEY, known);
}

/** Where "Find my row" found the row of the user. It counts for that day only. */
export interface FoundRow {
  readonly handle: string;
  readonly place: number | null;
  readonly page: number;
  readonly day: string;
}

/** What the last visit to a place found out after its first paint, so the next one draws it with the first paint. */
export interface PlaceRecord {
  /** The boxes of the sidebar by name, each as the rows it opened with. */
  readonly boxes?: Readonly<Record<string, unknown>>;
  /** The largest spelling of an organization, on the page of a smaller one. */
  readonly largest?: LocationOption | null;
  readonly mine?: FoundRow;
}

const placeKey = (scope: PlaceScope): string => Object.values(scope).join('/');
const readPlaces = (): [string, PlaceRecord][] => (read(PLACES_KEY) as [string, PlaceRecord][] | null) ?? [];

export function savedPlace(scope: PlaceScope): PlaceRecord {
  return readPlaces().find(([key]) => key === placeKey(scope))?.[1] ?? {};
}

/** Adds to the record of a place, and keeps the places visited last. */
export function savePlace(scope: PlaceScope, found: PlaceRecord): void {
  const key = placeKey(scope);
  const before = savedPlace(scope);
  const next: PlaceRecord = { ...before, ...found, boxes: { ...before.boxes, ...found.boxes } };
  const others = readPlaces().filter(([other]) => other !== key);
  write(PLACES_KEY, [[key, next], ...others].slice(0, MAX_PLACES));
}
