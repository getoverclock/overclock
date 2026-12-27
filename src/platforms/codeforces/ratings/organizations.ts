import type { Institution, InstitutionDataset, InstitutionGroup } from './institution-data';
import type { LocationOption } from './location-options';
import { normalizeOrganizationName, organizationKey } from './organization-names';

/** One row of the organization picker: every Codeforces spelling of one organization, with the users summed. */
export interface OrganizationEntry {
  /** The institution id, or `key:<normalized name>` for an organization the dataset does not know. */
  readonly id: string;
  /** The name to show first: the institution's short name, else the spelling with the most users. */
  readonly name: string;
  /** The institution's full name when it differs from `name`. */
  readonly fullName: string | null;
  readonly institution: Institution | null;
  readonly count: number;
  /** Codeforces options of this organization, most users first. Choosing the entry opens the first one. */
  readonly variants: readonly LocationOption[];
  /** Normalized names, spellings and acronyms: an exact match or the start of a word finds the entry. */
  readonly terms: readonly string[];
  /** The terms people read as the name, where a search also finds a part inside a word. */
  readonly names: readonly string[];
  /** Normalized names of the city, which rank after every name. */
  readonly cities: readonly string[];
}

/** The parts of the opened organization list that hold groups. */
export type GroupSection = 'universities' | 'companies' | 'schools';

const SECTION_OF_KIND: Readonly<Record<InstitutionGroup['kind'], GroupSection>> = {
  league: 'universities',
  family: 'universities',
  companies: 'companies',
  schools: 'schools',
  olympiads: 'schools',
};

export const sectionOfGroup = ({ kind }: Pick<InstitutionGroup, 'kind'>): GroupSection => SECTION_OF_KIND[kind];

const UNIT_OF_KIND: Readonly<Record<InstitutionGroup['kind'], string>> = {
  family: 'campuses',
  league: 'universities',
  companies: 'companies',
  schools: 'schools',
  olympiads: 'olympiads',
};

/** What several members of the group are called: "companies", "institutes". */
export const groupUnit = ({ kind, unit }: Pick<InstitutionGroup, 'kind' | 'unit'>): string =>
  unit ?? UNIT_OF_KIND[kind];

/** A group with the members that occur on this page, most users first. */
export interface OrganizationGroupEntry {
  readonly group: InstitutionGroup;
  readonly members: readonly OrganizationEntry[];
  readonly count: number;
}

const MERGE_STEP_SIZE = 300;
/** A family or league with one member on the page repeats that member's row. */
const MIN_GROUP_MEMBERS = 2;
/** Shorter words have too many neighbours at one edit ("mit", "nit", "vit"). */
const MIN_CORRECTED_WORD = 4;

function byCountThenName(a: { count: number; name: string }, b: { count: number; name: string }): number {
  return b.count - a.count || a.name.localeCompare(b.name);
}

function uniqueNormalized(names: readonly (string | null)[]): string[] {
  return [...new Set(names.flatMap((name) => (name ? [normalizeOrganizationName(name)] : [])))].filter(Boolean);
}

/** The institution that `name`, as a person typed it on Codeforces, belongs to; null when the dataset knows none. */
export function institutionOfName(name: string, dataset: InstitutionDataset | null): Institution | null {
  const key = normalizeOrganizationName(name);
  return dataset?.institutions.find((institution) => institution.keys.includes(key)) ?? null;
}

/** Whether `name` is an answer that names no organization ("none", "student"), which no list or head repeats. */
export function namesNoOrganization(name: string, dataset: InstitutionDataset | null): boolean {
  return dataset?.notOrganizations?.includes(organizationKey(name)) ?? false;
}

/**
 * The normalized names of a whole family with no campus ("nit", "vit university"); none for a league. A family with an
 * empty list has none either: "hse" is the Moscow campus.
 */
function familyKeys(group: InstitutionGroup): string[] {
  if (group.kind !== 'family') return [];
  return [...(group.keys ?? [normalizeOrganizationName(group.shortName)])];
}

/** The name an institution goes by in lists: its short name, else its name. */
export function institutionTitle(institution: Institution): string {
  return institution.shortName ?? institution.name;
}

/**
 * Merges the organization options into one entry per organization. Options with the same normalized name, or whose
 * normalized name the dataset maps to one institution, become one entry with the counts summed.
 */
export function mergeOrganizations(
  options: readonly LocationOption[],
  dataset: InstitutionDataset | null,
  minUsers = 0,
): OrganizationEntry[] {
  const steps = mergeOrganizationsInSteps(options, dataset, minUsers);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * `mergeOrganizations` that yields after every `MERGE_STEP_SIZE` options or entries, for work in idle turns. An
 * organization with fewer than `minUsers` users over all its spellings gets no entry, nor does a name that names none.
 * The limit may depend on the institution, null for a name the dataset does not know.
 */
export function* mergeOrganizationsInSteps(
  options: readonly LocationOption[],
  dataset: InstitutionDataset | null,
  minUsers: number | ((institution: Institution | null) => number) = 0,
): Generator<void, OrganizationEntry[]> {
  const institutionByKey = new Map<string, Institution>();
  for (const institution of dataset?.institutions ?? [])
    for (const key of institution.keys) institutionByKey.set(key, institution);
  const noOrganization = new Set(dataset?.notOrganizations);
  const buckets = new Map<string, { institution: Institution | null; keys: Set<string>; variants: LocationOption[] }>();
  let done = 0;
  for (const option of options) {
    if (++done % MERGE_STEP_SIZE === 0) yield;
    const key = organizationKey(option.name);
    if (noOrganization.has(key)) continue;
    const institution = institutionByKey.get(key) ?? null;
    const id = institution ? institution.id : `key:${key}`;
    let bucket = buckets.get(id);
    if (!bucket) buckets.set(id, (bucket = { institution, keys: new Set(), variants: [] }));
    bucket.keys.add(key);
    bucket.variants.push(option);
  }
  // A family's bare name ("iit") is an acronym some members carry in ROR; as a term it would rank one campus first.
  // Another institution keeps it: "vit" is also the acronym of three that are no campus of that family.
  const familyNames = new Map<string, Set<string>>();
  for (const group of dataset?.groups ?? []) {
    const keys = familyKeys(group);
    if (keys.length === 0) continue;
    for (const id of group.members) familyNames.set(id, new Set([...(familyNames.get(id) ?? []), ...keys]));
  }
  const entries: OrganizationEntry[] = [];
  for (const [id, { institution, keys, variants }] of buckets) {
    if (++done % MERGE_STEP_SIZE === 0) yield;
    const count = variants.reduce((sum, variant) => sum + variant.count, 0);
    if (count < (typeof minUsers === 'number' ? minUsers : minUsers(institution))) continue;
    variants.sort(byCountThenName);
    const largest = variants[0];
    if (!largest) continue;
    const name = institution ? institutionTitle(institution) : largest.name;
    const isTerm = (term: string): boolean => term !== '' && !familyNames.get(id)?.has(term);
    const names = [
      ...new Set([...keys, ...uniqueNormalized([institution?.name ?? null, institution?.shortName ?? null])]),
    ];
    entries.push({
      id,
      name,
      fullName: institution && institution.name !== name ? institution.name : null,
      institution,
      count,
      variants,
      // Every key and alias, because "iitb" is a key of IIT Bombay that only 7 people chose as their spelling.
      terms: institution
        ? [...new Set([...names, ...institution.keys, ...institution.aliases])].filter(isTerm)
        : names.filter(isTerm),
      names: names.filter(isTerm),
      cities: institution ? uniqueNormalized([institution.city, institution.displayCity]) : [],
    });
  }
  return entries.sort(byCountThenName);
}

/**
 * The groups of every kind together, most users first, each with the members that occur in `entries`. A family also holds
 * the rows that name it with no campus ("NIT"), which the dataset never matches to one institution. A group with one
 * institution on the page is left out: its member's own row says the same.
 */
export function organizationGroups(
  entries: readonly OrganizationEntry[],
  dataset: InstitutionDataset | null,
): OrganizationGroupEntry[] {
  const byInstitution = new Map(entries.flatMap((entry) => (entry.institution ? [[entry.institution.id, entry]] : [])));
  const unknown = new Map(entries.flatMap((entry) => (entry.institution ? [] : [[entry.id, entry]])));
  const groups: OrganizationGroupEntry[] = [];
  for (const group of dataset?.groups ?? []) {
    const known = group.members.flatMap((id) => byInstitution.get(id) ?? []);
    if (known.length < MIN_GROUP_MEMBERS) continue;
    const campusNotGiven = familyKeys(group).flatMap((key) => unknown.get(`key:${key}`) ?? []);
    const members = [...known, ...campusNotGiven].sort(byCountThenName);
    groups.push({ group, members, count: members.reduce((sum, member) => sum + member.count, 0) });
  }
  return groups.sort((a, b) => b.count - a.count);
}

/** Whether a search for `text` names the whole group: the start of its id, short name, name or a bare name. */
export function groupMatches(group: InstitutionGroup, text: string): boolean {
  return [
    group.id,
    normalizeOrganizationName(group.name),
    normalizeOrganizationName(group.shortName),
    ...familyKeys(group),
  ].some((name) => name.startsWith(text));
}

/** The row people wrote as the bare acronym, of which the dataset does not say whose it is. */
const BARE_NAME = 0;
const EXACT = 1;
const WORD_START = 2;
const INSIDE_WORD = 3;
const CITY = 4;

/** A search text in the forms its comparisons need, made once for the thousands of terms they run over. */
interface Query {
  readonly text: string;
  /** With a space before it: found inside a term, it starts a word. */
  readonly word: string;
  readonly compact: string;
}

const startsWord = (term: string, query: Query): boolean => term.startsWith(query.text) || term.includes(query.word);

/** Whether `term` is the search text, spaces aside. The cheap tests come first: this runs over every key and alias. */
const isExact = (term: string, { text, compact }: Query): boolean =>
  term === text ||
  (term.length >= compact.length &&
    term.charCodeAt(0) === compact.charCodeAt(0) &&
    term.includes(' ') &&
    term.replaceAll(' ', '') === compact);

/** How well `entry` matches, lower is better; -1 for no match. */
function entryScore(entry: OrganizationEntry, query: Query): number {
  if (entry.institution === null && entry.id === `key:${query.text}`) return BARE_NAME;
  let best = -1;
  for (const term of entry.terms) {
    if (isExact(term, query)) return EXACT;
    if (best === -1 && startsWord(term, query)) best = WORD_START;
  }
  if (best !== -1) return best;
  // An acronym or alias never matches from its middle: the letters of "МГУ" also sit inside the alias "тюмгу" (Tyumen).
  if (entry.names.some((name) => name.includes(query.text))) return INSIDE_WORD;
  return entry.cities.some((city) => startsWord(city, query)) ? CITY : -1;
}

interface SearchedText {
  readonly words: string;
  readonly compact: string;
}
const searchedTexts = new WeakMap<OrganizationEntry, SearchedText>();

/** Everything a search looks at in `entry`, as one text: one look into it rules out nearly every entry. */
function searchedText(entry: OrganizationEntry): SearchedText {
  const kept = searchedTexts.get(entry);
  if (kept) return kept;
  const words = [entry.id, ...entry.names, ...entry.terms, ...entry.cities].join('\n');
  const text = { words, compact: words.replaceAll(' ', '') };
  searchedTexts.set(entry, text);
  return text;
}

/** Prepares `entries` for {@link searchOrganizations}, so the first key does not wait for it. */
export function prepareOrganizationSearch(entries: readonly OrganizationEntry[]): void {
  for (const entry of entries) searchedText(entry);
}

/**
 * The entries a search matches, best first: the row of that very name when no institution owns it ("MIT", which two
 * may mean), then an exact name, spelling or acronym, then a word that starts with the
 * query, then a match inside a word of a name, then a city; more users first within each. `iitb`, `iit bombay` and
 * `indian institute of technology bombay` all find IIT Bombay.
 */
export function searchOrganizations(entries: readonly OrganizationEntry[], text: string): OrganizationEntry[] {
  const normalized = normalizeOrganizationName(text);
  if (!normalized) return [...entries];
  const query: Query = { text: normalized, word: ` ${normalized}`, compact: normalized.replaceAll(' ', '') };
  const scored: { entry: OrganizationEntry; score: number }[] = [];
  for (const entry of entries) {
    const { words, compact } = searchedText(entry);
    if (!words.includes(normalized) && !compact.includes(query.compact)) continue;
    const score = entryScore(entry, query);
    if (score !== -1) scored.push({ entry, score });
  }
  return scored.sort((a, b) => a.score - b.score || b.entry.count - a.entry.count).map(({ entry }) => entry);
}

/** Whether one inserted, missing, wrong or swapped letter turns `a` into `b`. Equal words count too. */
export function isWithinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  const restA = a.slice(start);
  const restB = b.slice(start);
  if (restA.length !== restB.length)
    return restA.length > restB.length ? restA.slice(1) === restB : restA === restB.slice(1);
  if (restA.slice(1) === restB.slice(1)) return true;
  const [firstA, secondA] = restA;
  const [firstB, secondB] = restB;
  return firstA === secondB && secondA === firstB && restA.slice(2) === restB.slice(2);
}

/**
 * The entries that match when each word of the search may hold one typing error: every word is, or is one edit from, a
 * word of one name, spelling or city. Most users first. For "Did you mean", after `searchOrganizations` found nothing.
 */
export function searchWithTypingErrors(entries: readonly OrganizationEntry[], text: string): OrganizationEntry[] {
  const words = normalizeOrganizationName(text).split(' ').filter(Boolean);
  if (!words.some((word) => word.length >= MIN_CORRECTED_WORD)) return [];
  const known = new Map<string, boolean[]>();
  const matchesOf = (word: string): boolean[] => {
    let matches = known.get(word);
    if (!matches) {
      matches = words.map((typed) =>
        typed.length >= MIN_CORRECTED_WORD ? isWithinOneEdit(typed, word) : word.startsWith(typed),
      );
      known.set(word, matches);
    }
    return matches;
  };
  const matchesTerm = (term: string): boolean => {
    const found = term.split(' ').map(matchesOf);
    return words.every((_, at) => found.some((matches) => matches[at]));
  };
  return entries.filter((entry) => entry.terms.some(matchesTerm) || entry.cities.some(matchesTerm));
}
