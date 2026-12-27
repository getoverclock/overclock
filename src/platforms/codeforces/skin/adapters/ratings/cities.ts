import { type CityPlace, foldedCity } from '@/platforms/codeforces/components/place-map/map-dots';
import type { OrganizationEntry } from '@/platforms/codeforces/ratings/organizations';

import { cityName, distanceKm, type OrganizationRow, organizationRow, pointOf } from './nearby';

/** Two points of one city name farther apart than this are two cities. */
const OTHER_CITY_KM = 100;

/** A city of a country with the people of its organizations. A country page of Codeforces has no people per city. */
export interface CityPeople {
  readonly name: string;
  /** The people who list an organization of this city, over all its spellings. */
  readonly people: number;
  /** Where the city is, the place with most people first. Two cities of one name (Arlington) are two places. */
  readonly places: readonly CityPlace[];
  /** Its organizations, most people first. */
  readonly organizations: readonly OrganizationRow[];
}

/** The places of a city, from its organizations with most people first. An organization without a point is left out. */
function placesOf(entries: readonly OrganizationEntry[]): CityPlace[] {
  const places: { lat: number; lng: number; people: number; colleges: number }[] = [];
  for (const { institution, count } of entries) {
    const point = institution && pointOf(institution);
    if (!point) continue;
    const known = places.find((place) => distanceKm(place, point) < OTHER_CITY_KM);
    if (known) {
      known.people += count;
      known.colleges++;
    } else places.push({ ...point, people: count, colleges: 1 });
  }
  return places.sort((a, b) => b.people - a.people);
}

/** The cities of the country with ISO code `country`, most people first; `entries` are the organizations of the page. */
export function citiesOf(entries: readonly OrganizationEntry[], country: string): CityPeople[] {
  const byName = new Map<string, OrganizationEntry[]>();
  for (const entry of entries) {
    const { institution } = entry;
    const name = institution?.country === country ? cityName(institution) : null;
    if (!name || entry.count === 0) continue;
    const there = byName.get(name);
    if (there) there.push(entry);
    else byName.set(name, [entry]);
  }
  return [...byName]
    .map(([name, unsorted]): CityPeople => {
      const there = [...unsorted].sort((a, b) => b.count - a.count);
      const places = placesOf(there);
      return {
        name,
        people: there.reduce((sum, { count }) => sum + count, 0),
        places,
        organizations: there.map((entry) => organizationRow(entry)),
      };
    })
    .sort((a, b) => b.people - a.people || a.name.localeCompare(b.name));
}

/** The name Codeforces has a list for, out of the ones seen to work; null when `city` is not one of them. */
export function listedCityName(city: string, known: readonly string[]): string | null {
  return known.find((name) => foldedCity(name) === foldedCity(city)) ?? null;
}
