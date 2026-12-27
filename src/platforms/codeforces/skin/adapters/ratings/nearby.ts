import type { Institution } from '@/platforms/codeforces/ratings/institution-data';
import { institutionTitle, type OrganizationEntry } from '@/platforms/codeforces/ratings/organizations';
import { isSchool } from '@/platforms/codeforces/ratings/schools';

/** The points are mostly city centres, so two of them this close are one city. */
const SAME_CITY_KM = 5;
const NEARBY_KM = 50;
const DISTANCE_STEP_KM = 5;
const EARTH_RADIUS_KM = 6371;

export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

/** The distance between two points along the surface of the earth. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const radians = (degrees: number): number => (degrees * Math.PI) / 180;
  const half = (from: number, to: number): number => Math.sin(radians(to - from) / 2) ** 2;
  const chord = half(a.lat, b.lat) + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * half(a.lng, b.lng);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(chord)));
}

/** The points are too rough for more than steps of 5 km. */
export const roughKm = (km: number): number =>
  Math.max(DISTANCE_STEP_KM, Math.round(km / DISTANCE_STEP_KM) * DISTANCE_STEP_KM);

/** An organization as a row of the sidebar. Kept in the page's storage, so it holds plain data. */
export interface OrganizationRow {
  /** The id of its most used spelling, which its link opens. */
  readonly id: string;
  readonly name: string;
  readonly logo: string | null;
  readonly people: number;
  /** "Noida, about 10 km", the second line of a row of the list "Nearby". */
  readonly note?: string;
}

export function organizationRow(entry: OrganizationEntry, note?: string): OrganizationRow {
  const { institution, name, variants, count } = entry;
  return {
    id: variants[0]?.value ?? '',
    name: institution ? institutionTitle(institution) : name,
    logo: institution?.logo ?? null,
    people: count,
    ...(note === undefined ? {} : { note }),
  };
}

export const cityName = (institution: Institution): string | null => institution.displayCity ?? institution.city;

/** A city with its country: the same name in another country is another city. */
export interface NearbyOrigin {
  readonly country: string;
  readonly city: string;
  readonly point: GeoPoint;
}

export const pointOf = ({ lat, lng }: Institution): GeoPoint | null =>
  lat === null || lng === null ? null : { lat, lng };

const isInCity = (institution: Institution, country: string, city: string): boolean =>
  institution.country === country && (institution.city === city || institution.displayCity === city);

/** Where an organization is, or null when the data does not say. */
export function originOf(institution: Institution): NearbyOrigin | null {
  const city = cityName(institution);
  const point = pointOf(institution);
  return institution.country && city && point ? { country: institution.country, city, point } : null;
}

/** Where a city is: the point of the first organization there. */
export function originOfCity(
  entries: readonly OrganizationEntry[],
  country: string,
  city: string,
): NearbyOrigin | null {
  for (const { institution } of entries) {
    const point = institution && isInCity(institution, country, city) ? pointOf(institution) : null;
    if (point) return { country, city, point };
  }
  return null;
}

/**
 * The organizations within about 50 km of `origin`, nearest first and at one distance most people first, `self` and
 * every school left out, because the people of a school are minors. Two places are at one distance when their rows say the same distance. Only `entries`, the ones with a count on
 * the page, are known.
 */
export function nearby(
  entries: readonly OrganizationEntry[],
  origin: NearbyOrigin,
  self: Institution | null,
): OrganizationRow[] {
  const found: { entry: OrganizationEntry; note: string; km: number }[] = [];
  for (const entry of entries) {
    const { institution } = entry;
    if (!institution || institution === self || isSchool(institution)) continue;
    const point = pointOf(institution);
    const exact = point ? distanceKm(origin.point, point) : Infinity;
    const city = cityName(institution);
    if (exact < SAME_CITY_KM || isInCity(institution, origin.country, origin.city))
      found.push({ entry, note: city ?? origin.city, km: 0 });
    else if (exact <= NEARBY_KM) {
      const km = roughKm(exact);
      found.push({ entry, note: [city, `about ${String(km)} km`].filter(Boolean).join(', '), km });
    }
  }
  found.sort((a, b) => a.km - b.km || b.entry.count - a.entry.count);
  return found.map(({ entry, note }) => organizationRow(entry, note));
}
