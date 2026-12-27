import { el } from '@/core/dom/create-element';
import {
  type CityBand,
  cityBand,
  cityBox,
  hasCityBand,
  hasMap,
} from '@/platforms/codeforces/components/place-map/place-map';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { countryCode } from '@/platforms/codeforces/ratings/countries';
import { currentHandle } from '@/platforms/codeforces/session';

import { type CityPeople, listedCityName } from './cities';
import type { NearbyOrigin } from './nearby';
import { knownCities, savedOwnPlaces } from './place-memory';
import { cityPath, countryPath } from './place-scope';

/** On the element with a map: `band` on a country page, `box` on an organization or city page. */
const PLACE_MAP_ATTRIBUTE = 'data-oc-place-map';

const placeMapHost = (host: 'band' | 'box', map: HTMLElement): HTMLElement =>
  el('div', { class: 'oc oc-place-map', [PLACE_MAP_ATTRIBUTE]: host }, map);

/** What a map needs to know about the open page. It comes when the organizations of the page are counted. */
export interface PlaceMapFacts {
  /** The country as Codeforces writes it, and its ISO 3166-1 alpha-2 code. */
  readonly country: string;
  readonly code: string;
  /** The chosen city, or the city of the chosen organization; null on a country page. */
  readonly origin: NearbyOrigin | null;
  /** The cities of the country, most people first. */
  readonly cities: readonly CityPeople[];
}

let facts: PlaceMapFacts | null = null;
const listeners = new Set<(facts: PlaceMapFacts) => void>();

/**
 * Calls `listener` with the facts of the page, at once when they are there. Returns a function that stops it.
 */
function onPlaceMapFacts(listener: (facts: PlaceMapFacts) => void): () => void {
  listeners.add(listener);
  if (facts) listener(facts);
  return () => listeners.delete(listener);
}

export function tellPlaceMapFacts(next: PlaceMapFacts): void {
  facts = next;
  for (const listener of listeners) listener(next);
}

/**
 * The address of the list of a city, or null when Codeforces is not known to have one: it sends a name it does not know
 * to its home page.
 */
export function cityListPath(country: string, city: string): string | null {
  const listed = listedCityName(city, knownCities(country));
  return listed === null ? null : cityPath(country, listed);
}

/**
 * What a click on a city does, from the list of cities and from the map: the box "Cities" opens the colleges of the
 * city in place, with the list of everyone there when Codeforces has one.
 */
function openCity(name: string): void {
  emitPageEvent('oc-ratings-open-city', name);
}

let band: CityBand | null = null;
/** The sidebar may draw the list before the band is on the page. */
let bandList: { readonly list: HTMLElement; readonly open: ReadonlySet<string> } | null = null;

/** The map of a country with enough cities, with their list, or null. */
export function countryBandHost(country: string, signal: AbortSignal): HTMLElement | null {
  const code = countryCode(country);
  if (!hasCityBand(code)) return null;
  const own = savedOwnPlaces(currentHandle());
  const made = cityBand({
    code,
    country,
    ownCity: own?.country === country ? own.city : null,
    onPick: openCity,
    signal,
  });
  band = made;
  if (bandList) made.showList(bandList.list, bandList.open);
  const stop = onPlaceMapFacts(({ cities }) => {
    made.showCities(cities);
  });
  signal.addEventListener('abort', () => {
    stop();
    if (band === made) band = null;
    bandList = null;
  });
  return placeMapHost('band', made.element);
}

/** Puts the list of the cities into the band of the country; false when it has none, and the sidebar keeps the list. */
export function showInCountryBand(country: string, list: HTMLElement, open: ReadonlySet<string>): boolean {
  if (!hasCountryBand(country)) return false;
  bandList = { list, open };
  band?.showList(list, open);
  return true;
}

export const hasCountryBand = (country: string): boolean => hasCityBand(countryCode(country));
/** Brings the row of a city into view in the band. */
export const goToBandRow = (name: string): void => band?.goToRow(name);

/** The card with the city of an organization or city page; null for a country without a map. */
export function cityMapHost(
  { country: code, city, point }: NearbyOrigin,
  country: string,
  isOwn: boolean,
  signal: AbortSignal,
): HTMLElement | null {
  if (!hasMap(code)) return null;
  const made = cityBox({ code, country, city, ...point, isOwn, href: countryPath(country), signal });
  signal.addEventListener(
    'abort',
    onPlaceMapFacts(({ cities }) => {
      made.showCities(cities);
    }),
  );
  return placeMapHost('box', made.element);
}
