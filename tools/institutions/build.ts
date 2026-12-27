import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  type Institution,
  type InstitutionDataset,
  type InstitutionGroup,
  type LogoAttribution,
} from '../../src/platforms/codeforces/ratings/institution-data';
import { normalizeOrganizationName, organizationKey } from '../../src/platforms/codeforces/ratings/organization-names';
import { CURATED_KEYS, DISPLAY_CITIES, PLACE_CORRECTIONS } from './aliases';
import { readRatingsPage } from './codeforces-options';
import { FAMILY_SHORT_NAMES, GROUPS } from './groups';
import { isDenied } from './logo-deny';
import { LOGO_OVERRIDES } from './logo-overrides';
import { isWordLogo } from './logo-shapes';
import { buildLogos } from './logos';
import { loneSpellings } from './lone-spellings';
import { type KeyMatch, matchKey } from './match';
import { notOrganizations } from './not-organizations';
import { organizationIds } from './organization-ids';
import {
  ATTRIBUTION_FILE,
  DATA_DIR,
  DATASET_FILE,
  LOGO_DIR,
  LONE_SPELLINGS_FILE,
  ORGANIZATION_IDS_FILE,
  PUBLIC_DIR,
  RATINGS_FIXTURE,
} from './paths';
import { isEligible, RorIndex } from './resolve';
import { AMBIGUOUS_ACRONYMS, DECIDED_ACRONYMS, EXTRA_RECORDS, REVIEWED_KEYS } from './reviewed';
import { loadRorRecords, type RorRecord } from './ror';
import { REVIEWED_ITEMS, type SearchNames, searchNames, sharesName } from './search-names';
import { titleOf, unofficialWords } from './titles';
import { loadWikidataNames, type WikidataNames } from './wikidata-names';

/** Smaller keys are mostly typos and jokes; a key in `reviewed-keys.json` counts whatever its size. */
const MIN_USERS = 3;
const TOP_INSTITUTIONS = 40;
/** The 40 largest institutions by Codeforces users, committed so a matcher change that moves one shows in review. */
const TOP_INSTITUTIONS_FILE = join(import.meta.dirname, 'top-institutions.json');
const LOGO_MIN_USERS = 10;
const MAX_LOGO_BYTES = 6_000_000;
const MAX_DATASET_BYTES = 850_000;
/** Search names fill the file up to here, largest institutions first; the rest of the budget is for new matches. */
const SEARCH_NAMES_FILL_BYTES = 809_000;
/** These get native names first; in India people type English names, so smaller Indian institutions get theirs last. */
const LARGEST_INSTITUTIONS = 300;
/** `--dry-run` matches and reports without requesting logos or writing public files. */
const DRY_RUN = process.argv.includes('--dry-run');
/** `--keep-logos` writes the data with the logos that already ship and requests no new one. */
const KEEP_LOGOS = process.argv.includes('--keep-logos');
/** `--curated-logos` keeps them too and fetches only the missing logos that `logo-overrides.ts` names. */
const CURATED_LOGOS = process.argv.includes('--curated-logos');

function displayCityOf(city: string | null): string | null {
  if (city === null) return null;
  const shown = DISPLAY_CITIES[city] ?? city.normalize('NFKD').replace(/\p{M}+/gu, '');
  return shown === city ? null : shown;
}

function round(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10_000) / 10_000;
}

/** Names of the same search that several rules give, without the ones a longer name on the list already finds. */
function withoutPrefixes(names: readonly string[], known: ReadonlySet<string>): string[] {
  const all = [...known, ...names];
  return names.filter((name) => !all.some((other) => other !== name && other.startsWith(name)));
}

/** The logos that ship already and still match: a rerun looks only for the missing ones and changes no reviewed logo. */
function shippedLogos(institutionIds: ReadonlySet<string>): LogoAttribution[] {
  if (!existsSync(ATTRIBUTION_FILE)) return [];
  return (JSON.parse(readFileSync(ATTRIBUTION_FILE, 'utf8')) as LogoAttribution[]).filter((attribution) => {
    const override = LOGO_OVERRIDES[attribution.institution];
    return (
      institutionIds.has(attribution.institution) &&
      existsSync(join(LOGO_DIR, attribution.file)) &&
      !isDenied(attribution.institution, attribution.rung, attribution.sourceUrl) &&
      (override === undefined || override.url === attribution.sourceUrl)
    );
  });
}

function groupKeys(organizations: ReturnType<typeof readRatingsPage>['organizations']): Map<string, number> {
  const users = new Map<string, number>();
  for (const option of organizations) {
    const key = organizationKey(option.name);
    users.set(key, (users.get(key) ?? 0) + option.count);
  }
  return users;
}

/** The titles by institution id; a title two institutions would share stays with the larger one. */
function titlesOf(
  records: ReadonlyMap<string, RorRecord>,
  wikidataOf: ReadonlyMap<string, WikidataNames>,
  familyOf: ReadonlyMap<string, string>,
  keysByInstitution: ReadonlyMap<string, readonly string[]>,
  usersByKey: ReadonlyMap<string, number>,
  byUsers: readonly string[],
): Map<string, string> {
  const owners = new Map<string, number>();
  for (const { acronyms } of records.values())
    for (const key of new Set(acronyms.map(normalizeOrganizationName))) owners.set(key, (owners.get(key) ?? 0) + 1);
  const titles = new Map<string, string>();
  const taken = new Set<string>();
  const unofficial: string[] = [];
  for (const id of byUsers) {
    const record = records.get(id);
    if (!record) continue;
    const keys = new Set(keysByInstitution.get(id));
    const usersOf = (key: string): number => (keys.has(key) ? (usersByKey.get(key) ?? 0) : 0);
    const title = titleOf(record, {
      family: familyOf.get(id) ?? null,
      wikidata: wikidataOf.get(id),
      usersOf,
      users: [...keys].reduce((sum, key) => sum + usersOf(key), 0),
      isShared: (acronym) => (owners.get(normalizeOrganizationName(acronym)) ?? 0) > 1,
    });
    // Its own row has that title.
    if (title !== null && AMBIGUOUS_ACRONYMS.has(normalizeOrganizationName(title)))
      throw new Error(`The title ${title} of ${id} is an ambiguous acronym`);
    if (title === null || taken.has(title.toLowerCase())) continue;
    if (!familyOf.has(id)) {
      const words = unofficialWords(title, record, wikidataOf.get(id));
      if (words.length > 0) unofficial.push(`${id} "${title}": ${words.join(', ')}`);
    }
    taken.add(title.toLowerCase());
    titles.set(id, title);
  }
  if (unofficial.length > 0) throw new Error(`Titles with words no official name holds:\n${unofficial.join('\n')}`);
  return titles;
}

/**
 * Adds the native names, then the other official names, largest institutions first, until the file
 * reaches `SEARCH_NAMES_FILL_BYTES`. Returns how many institutions got each kind. A full name that another institution
 * of the dataset owns is left out, so it cannot lead to a namesake; a shared acronym is on every owner already.
 */
function addSearchNames(
  dataset: InstitutionDataset,
  institutions: readonly (Institution & { readonly aliases: string[] })[],
  namesById: ReadonlyMap<string, SearchNames>,
  byUsers: readonly string[],
): Record<'native' | 'others', number> {
  const byId = new Map(institutions.map((institution) => [institution.id, institution]));
  const ownerOf = new Map<string, string>();
  for (const { id, name, keys } of institutions)
    for (const key of [...keys, normalizeOrganizationName(name)]) ownerOf.set(key, id);
  let bytes = Buffer.byteLength(JSON.stringify(dataset));
  const served = { native: 0, others: 0 };
  const large = new Set(byUsers.slice(0, LARGEST_INSTITUTIONS));
  const isEarly = (id: string): boolean => large.has(id) || byId.get(id)?.country !== 'IN';
  const passes = [
    { kind: 'native', ids: byUsers.filter(isEarly) },
    { kind: 'others', ids: byUsers },
    { kind: 'native', ids: byUsers.filter((id) => !isEarly(id)) },
  ] as const;
  for (const { kind, ids } of passes) {
    for (const id of ids) {
      const institution = byId.get(id);
      if (!institution) continue;
      const { name, shortName, keys, aliases } = institution;
      const known = new Set([...keys, ...aliases, normalizeOrganizationName(name)]);
      if (shortName) known.add(normalizeOrganizationName(shortName));
      const fresh = (namesById.get(id)?.[kind] ?? []).filter(
        (alias) => !known.has(alias) && (ownerOf.get(alias) ?? id) === id,
      );
      const added = withoutPrefixes(fresh, known);
      const size = added.reduce((sum, alias) => sum + Buffer.byteLength(alias) + 3, 0);
      if (bytes + size > SEARCH_NAMES_FILL_BYTES) break;
      bytes += size;
      aliases.push(...added);
      served[kind] += 1;
    }
  }
  return served;
}

/**
 * The matched one-word keys that places of study in several countries share, by a name or acronym in ROR or the dataset,
 * and that `ambiguous-acronyms.json` does not decide. A new one needs a person: it may add people to a namesake.
 */
function undecidedAcronyms(
  matches: ReadonlyMap<string, KeyMatch>,
  index: RorIndex,
  namesById: ReadonlyMap<string, SearchNames>,
): string[] {
  const countriesOf = new Map<string, Set<string | null>>();
  const add = (key: string, country: string | null): void => {
    if (matches.has(key) && !key.includes(' ')) countriesOf.set(key, (countriesOf.get(key) ?? new Set()).add(country));
  };
  for (const record of index.byId.values())
    if (isEligible(record) && record.types.includes('education'))
      for (const name of [record.name, ...record.labels, ...record.aliases, ...record.acronyms])
        add(normalizeOrganizationName(name), record.country);
  for (const [id, { acronyms }] of namesById) for (const acronym of acronyms) add(acronym, index.resolve(id).country);
  for (const [key, { record }] of matches) add(key, record.country);
  return [...countriesOf]
    .filter(([key, countries]) => countries.size > 1 && !DECIDED_ACRONYMS.has(key))
    .map(([key, countries]) => `${key} (${[...countries].join(', ')})`);
}

async function main(): Promise<void> {
  const { organizations, countries } = readRatingsPage(RATINGS_FIXTURE);
  const countryKeys = new Set(countries.map((country) => normalizeOrganizationName(country.name)));
  const corrected = (await loadRorRecords()).map((record) => ({ ...record, ...PLACE_CORRECTIONS[record.id] }));
  const index = new RorIndex(corrected, EXTRA_RECORDS);
  const usersByKey = groupKeys(organizations);
  for (const key of REVIEWED_KEYS.keys()) if (!usersByKey.has(key)) usersByKey.set(key, 0);
  const totalUsers = organizations.reduce((sum, option) => sum + option.count, 0);

  const groups: InstitutionGroup[] = [];
  const familyOf = new Map<string, string>();
  const groupMemberIds = new Set<string>();
  const schoolIds = new Set<string>();
  const companyIds = new Set<string>();
  /** Companies and schools: a file of their site or of the favicon service has no page that says whose it is. */
  const knownLogoSourceOnly = new Set<string>();
  for (const source of GROUPS) {
    const members: string[] = [];
    for (const reference of source.members) {
      const record = index.tryResolve(reference);
      if (!record) {
        console.warn(`Group ${source.id}: no ROR record for ${reference}`);
        continue;
      }
      members.push(record.id);
      groupMemberIds.add(record.id);
      if (source.kind === 'family') familyOf.set(record.id, source.id);
    }
    if (source.kind === 'schools' || source.kind === 'olympiads') for (const id of members) schoolIds.add(id);
    if (source.kind === 'companies') for (const id of members) companyIds.add(id);
    if (source.kind !== 'league' && source.kind !== 'family') for (const id of members) knownLogoSourceOnly.add(id);
    const { id, name, shortName, kind, country, keys, unit } = source;
    groups.push({ id, name, shortName, kind, country, ...(keys && { keys }), ...(unit && { unit }), members });
  }

  const matches = new Map<string, KeyMatch>();
  const bigKeys = [...usersByKey]
    .filter(([key, users]) => users >= MIN_USERS || REVIEWED_KEYS.has(key))
    .sort((a, b) => b[1] - a[1]);
  for (const [key] of bigKeys) {
    const match = matchKey(key, index, countryKeys);
    if (match) matches.set(key, match);
  }

  const keysByInstitution = new Map<string, string[]>();
  const usersByInstitution = new Map<string, number>();
  for (const [key, users] of bigKeys) {
    const match = matches.get(key);
    if (!match) continue;
    const list = keysByInstitution.get(match.record.id) ?? [];
    list.push(key);
    keysByInstitution.set(match.record.id, list);
    usersByInstitution.set(match.record.id, (usersByInstitution.get(match.record.id) ?? 0) + users);
  }
  const curatedAliases = new Map<string, string[]>();
  for (const [key, reference] of Object.entries(CURATED_KEYS)) {
    const id = index.resolve(reference).id;
    curatedAliases.set(id, [...(curatedAliases.get(id) ?? []), key]);
  }

  const institutionIds = [...new Set([...keysByInstitution.keys(), ...groupMemberIds])].sort();
  const byUsers = [...institutionIds].sort(
    (first, second) => (usersByInstitution.get(second) ?? 0) - (usersByInstitution.get(first) ?? 0),
  );
  const logoIds = [
    ...new Set([
      ...byUsers.filter((id) => (usersByInstitution.get(id) ?? 0) >= LOGO_MIN_USERS),
      ...byUsers.filter((id) => groupMemberIds.has(id)),
    ]),
  ];
  const records = new Map(institutionIds.map((id) => [id, index.resolve(id)]));
  const wikidata = await loadWikidataNames(
    [...records.values()].flatMap(({ wikidata: item, country }) => (item ? [{ wikidata: item, country }] : [])),
  );
  const wikidataOf = new Map(
    [...records].flatMap(([id, record]) => {
      const names = wikidata.get(record.wikidata ?? '');
      // The item of an extra record is the record itself; ROR's link to an item is checked.
      return names && (id === record.wikidata || REVIEWED_ITEMS.has(id) || sharesName(record, names))
        ? [[id, names] as const]
        : [];
    }),
  );
  const unusedItems = [...records.values()].filter((record) => record.wikidata && !wikidataOf.has(record.id));
  const titles = titlesOf(records, wikidataOf, familyOf, keysByInstitution, usersByKey, byUsers);
  const shipped = shippedLogos(new Set(institutionIds));
  const withLogo = new Set(shipped.map((attribution) => attribution.institution));
  const logoCandidates = logoIds
    .filter((id) => !withLogo.has(id))
    .map((id) => {
      const record = index.byId.get(id);
      return {
        institution: id,
        wikidata: record?.wikidata ?? null,
        domain: record?.domain ?? null,
        country: record?.country ?? null,
        name: record?.name ?? null,
        otherNames: record ? [titles.get(id) ?? '', record.city ?? '', ...record.acronyms] : [],
      };
    });
  const shippedBytes = shipped.reduce((sum, { file }) => sum + statSync(join(LOGO_DIR, file)).size, 0);
  const wanted = CURATED_LOGOS
    ? logoCandidates.filter(({ institution }) => institution in LOGO_OVERRIDES)
    : logoCandidates;
  const added =
    DRY_RUN || KEEP_LOGOS
      ? []
      : await buildLogos(wanted, MAX_LOGO_BYTES - shippedBytes, CURATED_LOGOS ? 'curated' : 'all');
  const attributions = [...shipped, ...added].filter(
    ({ institution, rung }) => !(knownLogoSourceOnly.has(institution) && (rung === 'website' || rung === 'favicon')),
  );
  const logoOf = new Map(attributions.map((attribution) => [attribution.institution, attribution.file]));

  const namesById = new Map([...records].map(([id, record]) => [id, searchNames(record, wikidataOf.get(id))]));
  const undecided = undecidedAcronyms(matches, index, namesById);
  if (undecided.length > 0) throw new Error(`Shared acronyms to decide by hand: ${undecided.join('; ')}`);
  const ambiguousOf = new Map<string, string[]>();
  for (const [acronym, candidates] of AMBIGUOUS_ACRONYMS)
    for (const id of candidates) ambiguousOf.set(id, [...(ambiguousOf.get(id) ?? []), acronym]);
  const institutions = institutionIds.map((id) => {
    const record = index.resolve(id);
    const familyKeys = new Set(GROUPS.find((group) => group.id === familyOf.get(id))?.keys);
    return {
      id,
      name: record.name,
      shortName: titles.get(id) ?? null,
      family: familyOf.get(id) ?? null,
      ...(schoolIds.has(id) && { school: true }),
      country: record.country,
      city: record.city,
      displayCity: displayCityOf(record.city),
      lat: round(record.lat),
      lng: round(record.lng),
      domain: record.domain,
      logo: logoOf.get(id) ?? null,
      ...(companyIds.has(id) && isWordLogo(logoOf.get(id) ?? '') && { wordLogo: true }),
      keys: keysByInstitution.get(id) ?? [],
      aliases: [
        ...new Set([
          ...(namesById.get(id)?.acronyms ?? []),
          ...(curatedAliases.get(id) ?? []),
          ...(ambiguousOf.get(id) ?? []),
          ...((FAMILY_SHORT_NAMES[id] ?? FAMILY_SHORT_NAMES[record.name])?.aliases ?? []),
        ]),
      ].filter((alias) => !familyKeys.has(alias)),
    } satisfies Institution;
  });

  const matchedKeys = new Set(matches.keys());
  const dataset: InstitutionDataset = {
    version: 1,
    generatedAt: new Date().toISOString(),
    institutions,
    groups,
    notOrganizations: notOrganizations(
      bigKeys.map(([key]) => key).filter((key) => !matchedKeys.has(key)),
      countryKeys,
      matchedKeys,
    ),
  };
  const cuts = addSearchNames(dataset, institutions, namesById, byUsers);
  const json = `${JSON.stringify(dataset)}\n`;
  const top = byUsers.slice(0, TOP_INSTITUTIONS).flatMap((id) => {
    const institution = institutions.find((candidate) => candidate.id === id);
    if (!institution) return [];
    const { name, shortName, country, city } = institution;
    return [{ id, users: usersByInstitution.get(id) ?? 0, name, shortName, country, city }];
  });
  if (!DRY_RUN) {
    const listed = new Set(attributions.map((attribution) => attribution.file));
    for (const file of readdirSync(LOGO_DIR)) if (!listed.has(file)) rmSync(join(LOGO_DIR, file));
    writeFileSync(TOP_INSTITUTIONS_FILE, `${JSON.stringify(top, null, 2)}\n`);
    mkdirSync(PUBLIC_DIR, { recursive: true });
    writeFileSync(DATASET_FILE, json);
    writeFileSync(LONE_SPELLINGS_FILE, `${loneSpellings(organizations, dataset)}\n`);
    writeFileSync(ORGANIZATION_IDS_FILE, `${organizationIds(organizations, dataset)}\n`);
    writeFileSync(ATTRIBUTION_FILE, `${JSON.stringify(attributions, null, 2)}\n`);
  }

  const usersInBigKeys = bigKeys.reduce((sum, [, users]) => sum + users, 0);
  const matchedUsers = bigKeys.reduce((sum, [key, users]) => sum + (matches.has(key) ? users : 0), 0);
  const logoBytes = attributions.reduce(
    (sum, attribution) => sum + statSync(join(PUBLIC_DIR, 'logos', attribution.file)).size,
    0,
  );
  const datasetBytes = Buffer.byteLength(json);
  const ruleCounts = new Map<string, number>();
  for (const match of matches.values()) ruleCounts.set(match.rule, (ruleCounts.get(match.rule) ?? 0) + 1);
  const unmatched = bigKeys.filter(([key]) => !matches.has(key)).slice(0, 50);
  const percent = (part: number, whole: number): string => `${((100 * part) / whole).toFixed(1)}%`;
  const report = [
    `keys with ${MIN_USERS}+ users: ${bigKeys.length}`,
    `matched keys: ${matches.size} (${[...ruleCounts].map(([rule, count]) => `${rule} ${count}`).join(', ')})`,
    `users in ${MIN_USERS}+ keys: ${usersInBigKeys}, matched: ${matchedUsers} (${percent(matchedUsers, usersInBigKeys)})`,
    `users in all named organizations: ${totalUsers}, matched share: ${percent(matchedUsers, totalUsers)}`,
    `institutions: ${institutions.length}, groups: ${groups.length}`,
    `inner matches (check by eye): ${[...matches]
      .filter(([, match]) => match.rule === 'inner')
      .slice(0, 15)
      .map(([key, match]) => `${key} => ${match.record.name}`)
      .join('; ')}`,
    `titles that differ from the name: ${titles.size}`,
    `institutions with native names: ${cuts.native}, with other official names: ${cuts.others}, of ${byUsers.length} by users`,
    `Wikidata items not used, they share no name with the ROR record: ${unusedItems.map((record) => `${record.id} ${record.name}`).join('; ') || 'none'}`,
    `names that are no organization: ${dataset.notOrganizations?.length ?? 0}`,
    `logos: ${attributions.length} of ${logoIds.length} candidates, ${added.length} new, ${logoBytes} bytes`,
    `logo coverage by group: ${groups.map((group) => `${group.shortName} ${group.members.filter((id) => logoOf.has(id)).length}/${group.members.length}`).join(', ')}`,
    `logo misses in the top 100: ${byUsers
      .slice(0, 100)
      .filter((id) => !logoOf.has(id))
      .map((id) => index.byId.get(id)?.name ?? id)
      .join('; ')}`,
    `logo misses in groups: ${groups.flatMap((group) => group.members.filter((id) => !logoOf.has(id)).map((id) => `${group.shortName}: ${index.byId.get(id)?.name ?? id}`)).join('; ')}`,
    `logo coverage: ${[100, 300, 600].map((size) => `top ${size} ${byUsers.slice(0, size).filter((id) => logoOf.has(id)).length}`).join(', ')}`,
    `largest without a logo: ${byUsers
      .filter((id) => !logoOf.has(id))
      .slice(0, 30)
      .map(
        (id) =>
          `${institutions.find((institution) => institution.id === id)?.name ?? id} (${usersByInstitution.get(id) ?? 0})`,
      )
      .join('; ')}`,
    `institutions.json: ${datasetBytes} bytes`,
    '',
    '50 largest unmatched keys:',
    ...unmatched.map(([key, users]) => `${users}\t${key}`),
  ].join('\n');
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(join(DATA_DIR, 'coverage.txt'), `${report}\n`);
  console.log(report);
  if (datasetBytes > MAX_DATASET_BYTES) throw new Error(`institutions.json is ${datasetBytes} bytes`);
}

await main();
