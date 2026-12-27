import { foldedCity } from '@/platforms/codeforces/components/place-map/map-dots';
import { COUNTRY_CODES } from '@/platforms/codeforces/ratings/countries';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';
import type { OrganizationEntry } from '@/platforms/codeforces/ratings/organizations';
import { listedCityName } from '@/platforms/codeforces/skin/adapters/ratings/cities';
import { cityName } from '@/platforms/codeforces/skin/adapters/ratings/nearby';
import { knownCities } from '@/platforms/codeforces/skin/adapters/ratings/place-memory';
import { cityPath, countryPath } from '@/platforms/codeforces/skin/adapters/ratings/place-scope';

import type { PaletteItem } from './palette-list';
import { scopedQuery } from './search-kinds';
import { typeIntoPalette } from './type-into-palette';

const MIN_CITY_PEOPLE = 60;

/** Names people type for a country that Codeforces lists under another one. */
const OTHER_COUNTRY_NAMES: Readonly<Record<string, readonly string[]>> = {
  US: ['usa', 'america', 'us', 'united states of america', 'сша'],
  GB: ['uk', 'britain', 'great britain', 'england', 'scotland', 'англия'],
  KR: ['korea', 'south korea', 'корея'],
  KP: ['north korea'],
  AE: ['uae', 'emirates', 'оаэ'],
  CZ: ['czech republic'],
  TR: ['turkey', 'turkiye'],
  VN: ['viet nam'],
  RU: ['russian federation', 'рф'],
  NL: ['holland'],
  MM: ['burma'],
  CI: ['cote d ivoire'],
  IN: ['bharat', 'hindustan'],
  MK: ['macedonia'],
  SZ: ['swaziland'],
  CV: ['cape verde'],
};

const OTHER_CITY_NAMES: Readonly<Record<string, readonly string[]>> = {
  Bengaluru: ['bangalore'],
  Mumbai: ['bombay'],
  Kolkata: ['calcutta'],
  Chennai: ['madras'],
  Chittagong: ['chattogram'],
  Prayagraj: ['allahabad'],
  Moscow: ['москва'],
  'St Petersburg': ['saint petersburg', 'petersburg', 'spb', 'санкт петербург', 'питер', 'спб'],
  Novosibirsk: ['новосибирск'],
  Minsk: ['минск'],
  Almaty: ['алматы'],
  'New Delhi': ['delhi', 'ncr'],
  'Ho Chi Minh City': ['saigon', 'hcmc'],
};

const flagOf = (code: string): string => extensionUrl(`/flags/${code}.svg`);

function namesIn(language: string): (code: string) => string[] {
  try {
    const names = new Intl.DisplayNames([language], { type: 'region' });
    return (code) => [names.of(code)?.toLowerCase().replaceAll('ё', 'е') ?? ''].filter(Boolean);
  } catch {
    return () => [];
  }
}

const nameByCode = new Map(Object.entries(COUNTRY_CODES).map(([name, code]) => [code, name]));

/** The name Codeforces lists a country under; the code itself for one it does not list. */
export const countryNameOf = (code: string): string => nameByCode.get(code) ?? code;

export const flagOfCountry = (name: string): string | undefined => {
  const code = COUNTRY_CODES[name];
  return code === undefined ? undefined : flagOf(code);
};

let countries: readonly PaletteItem[] | null = null;

/** A row per country of Codeforces. Its Russian name finds it too. */
export function countryRows(): readonly PaletteItem[] {
  const russian = namesIn('ru');
  const english = namesIn('en');
  return (countries ??= Object.entries(COUNTRY_CODES).map(([name, code]) => ({
    kind: 'Country',
    title: name,
    sub: 'Country',
    aliases: [...new Set([...(OTHER_COUNTRY_NAMES[code] ?? []), ...english(code), ...russian(code)])],
    flag: flagOf(code),
    href: countryPath(name),
  })));
}

const cityRowsOf = new WeakMap<readonly OrganizationEntry[], readonly PaletteItem[]>();

/**
 * A row per larger city of the organizations. Codeforces sends a city name it does not know to its home page, so only a
 * city seen on Codeforces opens its own list; any other one lists its organizations here.
 */
export function cityRows(organizations: readonly OrganizationEntry[]): readonly PaletteItem[] {
  const kept = cityRowsOf.get(organizations);
  if (kept) return kept;
  const cities = new Map<string, { name: string; code: string; people: number; isCampus: boolean }>();
  for (const { institution, count } of organizations) {
    const name = institution ? cityName(institution) : null;
    if (!name || !institution?.country) continue;
    const key = `${institution.country} ${foldedCity(name)}`;
    const city = cities.get(key) ?? {
      name,
      code: institution.country,
      people: 0,
      isCampus: true,
    };
    city.isCampus &&= institution.name.startsWith(name);
    city.people += count;
    cities.set(key, city);
  }
  const rows = [...cities.values()]
    // A town that is known for one university of its name, such as Stanford, is that university in a search.
    .filter(({ people, isCampus }) => people >= MIN_CITY_PEOPLE && !isCampus)
    .sort((a, b) => b.people - a.people)
    .map(({ name, code }): PaletteItem => {
      const country = countryNameOf(code);
      const listed = listedCityName(name, knownCities(country));
      const row = {
        kind: 'City',
        title: name,
        aliases: [...new Set([...(OTHER_CITY_NAMES[name] ?? []), foldedCity(name)])],
        flag: flagOf(code),
      };
      return listed === null
        ? {
            ...row,
            sub: `City in ${country} · lists its organizations`,
            stay: true,
            opens: true,
            run: () => {
              typeIntoPalette(scopedQuery('organizations', name));
            },
          }
        : { ...row, sub: `City in ${country}`, href: cityPath(country, listed) };
    });
  cityRowsOf.set(organizations, rows);
  return rows;
}
