import { browser } from 'wxt/browser';

/**
 * The institution dataset that `tools/institutions/build.ts` writes to `public/institutions/institutions.json`. The
 * ratings page reads it lazily through the extension URL, so it never enters the content script bundle.
 */
export interface InstitutionDataset {
  readonly version: 1;
  readonly generatedAt: string;
  readonly institutions: readonly Institution[];
  readonly groups: readonly InstitutionGroup[];
  /** Exact normalized names that name no organization (`none`, `student`): kept out of the opened list. */
  readonly notOrganizations?: readonly string[];
}

export interface Institution {
  /** A school or an olympiad by its group; `isSchool` knows the others by their name. */
  readonly school?: true;
  /** The ROR id without its URL prefix (`02qyf5152`); a Wikidata id (`Q6973735`) or `x-<name>` when ROR has no record. */
  readonly id: string;
  readonly name: string;
  /** The common short name or acronym, for example `IIT Bombay` or `MIT`; null when none is known. */
  readonly shortName: string | null;
  /** The id of the family the institution belongs to (`iit`, `nit`), or null. Leagues list members themselves. */
  readonly family: string | null;
  /** ISO 3166-1 alpha-2 code, upper case. */
  readonly country: string | null;
  /** The exact GeoNames city of ROR, for the map: `Pilāni`, `Sancoale`. */
  readonly city: string | null;
  /** The name to show when it differs from `city`: no diacritics, or the town or state a campus is known by (`Goa`). */
  readonly displayCity: string | null;
  readonly lat: number | null;
  readonly lng: number | null;
  /** The website host without `www.`, for example `iitb.ac.in`. */
  readonly domain: string | null;
  /** A file name under `public/institutions/logos/`, or null. */
  readonly logo: string | null;
  /** A company whose logo is a word or very wide, so the small tile of its group leaves it out. */
  readonly wordLogo?: true;
  /** Codeforces organization names after `normalizeOrganizationName` that belong to this institution. */
  readonly keys: readonly string[];
  /** Normalized official names for search: acronyms, which several institutions may share, and native names (`мгу`). */
  readonly aliases: readonly string[];
}

export interface InstitutionGroup {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  /**
   * A league is a named association (Ivy League); a family is one system with many campuses (the IITs). The other
   * kinds hold no university.
   */
  readonly kind: 'league' | 'family' | 'companies' | 'schools' | 'olympiads';
  readonly country: string | null;
  /** What several members are called where the word of the kind is wrong: "networks", or "organizations" for a mixed group. */
  readonly unit?: string;
  /** Institution ids. */
  readonly members: readonly string[];
  /** Families only: normalized names of the whole family with no campus (`uc`, `university california`). */
  readonly keys?: readonly string[];
}

/** Where a logo came from, best first: Wikidata logo, seal or coat of arms on Commons, a Wikipedia infobox, the institution's own site, a favicon service. */
export type LogoSource =
  | 'wikidata-logo'
  | 'wikidata-seal'
  | 'wikidata-arms'
  | 'wikipedia'
  | 'website'
  | 'commons-search'
  | 'wikipedia-search'
  | 'favicon'
  | 'curated';

/** One logo's origin and license; `public/institutions/logo-attribution.json` holds a list. */
export interface LogoAttribution {
  /** A file name under `public/institutions/logos/`, a WebP of at most 64 px. */
  readonly file: string;
  readonly institution: string;
  readonly rung: LogoSource;
  /** The URL the image was downloaded from. */
  readonly sourceUrl: string;
  /** The file's description page (Commons or Wikipedia), or null for a website or favicon image. */
  readonly filePage: string | null;
  readonly author: string | null;
  /** The license the source states, or null when it states none. */
  readonly license: string | null;
  readonly licenseUrl: string | null;
  /** Set when no free license is known: the logo identifies the institution and stays its owner's trademark. */
  readonly note: string | null;
}

/** Read once: an open page has no `runtime` after an update, and the files of the package keep their address. */
const PACKAGE_URL = browser.runtime.getURL('/');

/** A file under `public/` by its URL, for a `path` that starts with a slash. */
export const extensionUrl = (path: string): string => `${PACKAGE_URL}${path.slice(1)}`;

let dataset: Promise<InstitutionDataset | null> | null = null;
let loaded: InstitutionDataset | null | undefined;

/** The institution dataset that ships with the extension, loaded once. */
export function loadInstitutions(): Promise<InstitutionDataset | null> {
  dataset ??= fetch(extensionUrl('/institutions/institutions.json'))
    .then((response) => (response.ok ? (response.json() as Promise<InstitutionDataset>) : null))
    .catch(() => null)
    .then((read) => (loaded = read));
  return dataset;
}

/** The dataset when it is already read, for a first paint that does not wait; undefined before that. */
export const loadedInstitutions = (): InstitutionDataset | null | undefined => loaded;

/**
 * The Codeforces ids whose name shares its organization with no other name, as `tools/institutions/lone-spellings.ts`
 * writes them; empty when the file cannot be read, and then every name is merged like a new one.
 */
export function loadLoneSpellings(): Promise<ReadonlySet<number>> {
  return fetch(extensionUrl('/institutions/lone-spellings.txt'))
    .then((response) => (response.ok ? response.text() : ''))
    .catch(() => '')
    .then(parseLoneSpellings);
}

/** Reads ascending ids, each written as its base 36 distance to the one before. */
export function parseLoneSpellings(text: string): ReadonlySet<number> {
  const ids = new Set<number>();
  let id = 0;
  if (text) for (const distance of text.trim().split(' ')) ids.add((id += Number.parseInt(distance, 36)));
  return ids;
}

/**
 * The Codeforces id and the users of each larger organization, as `tools/institutions/organization-ids.ts` writes them;
 * empty when the file cannot be read.
 */
export function loadOrganizationIds(): Promise<readonly OrganizationId[]> {
  return fetch(extensionUrl('/institutions/organization-ids.txt'))
    .then((response) => (response.ok ? response.text() : ''))
    .catch(() => '')
    .then(parseOrganizationIds);
}

export interface OrganizationId {
  /** The id of the institution, or null for an organization the dataset does not know. */
  readonly institution: string | null;
  /** Empty for an institution. */
  readonly name: string;
  readonly value: string;
  readonly count: number;
}

export function parseOrganizationIds(text: string): readonly OrganizationId[] {
  return text.split('\n').flatMap((line) => {
    const [, first = '', id = '', count = ''] = /^(.+) (\w+) (\w+)$/.exec(line) ?? [];
    if (!first) return [];
    const isUnknown = first.startsWith('=');
    return [
      {
        institution: isUnknown ? null : first,
        name: isUnknown ? first.slice(1) : '',
        value: String(Number.parseInt(id, 36)),
        count: Number.parseInt(count, 36),
      },
    ];
  });
}
