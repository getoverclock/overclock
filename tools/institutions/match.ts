import { normalizeOrganizationName } from '../../src/platforms/codeforces/ratings/organization-names';
import { CAMPUS_CITY_SPELLINGS, CURATED_KEYS, FAMILY_PREFIXES, UNMATCHABLE_KEYS } from './aliases';
import { GROUPS } from './groups';
import { preferredRecord, type RorIndex } from './resolve';
import { AMBIGUOUS_ACRONYMS, REVIEWED_KEYS } from './reviewed';
import { type RorRecord } from './ror';

export type MatchRule = 'reviewed' | 'curated' | 'name' | 'name-city' | 'alias' | 'acronym' | 'campus' | 'inner';

export interface KeyMatch {
  readonly record: RorRecord;
  readonly rule: MatchRule;
}

function normalizedCity(record: RorRecord): string {
  return (record.city ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();
}

/** A key that ends or starts with the campus city of a ROR record with the rest of the key as its name. */
function matchNameWithCity(key: string, index: RorIndex): RorRecord | undefined {
  const words = key.split(' ');
  if (words.length < 2) return undefined;
  for (const [name, city] of [
    [words.slice(0, -1).join(' '), words.at(-1)],
    [words.slice(1).join(' '), words[0]],
  ] as const) {
    const candidates = (index.byName.get(name) ?? []).filter((record) => normalizedCity(record) === city);
    const record = preferredRecord(candidates);
    if (record) return record;
  }
  return undefined;
}

function rewriteCampusCity(key: string): string | undefined {
  const words = key.split(' ');
  if (!FAMILY_PREFIXES.some((prefix) => prefix === words[0])) return undefined;
  const rewritten = words.map((word) => CAMPUS_CITY_SPELLINGS[word] ?? word).join(' ');
  return rewritten === key ? undefined : rewritten;
}

const MAX_DROPPED_LEADING_WORDS = 3;
const UNIT_WORDS = new Set(['faculty', 'department', 'dept', 'school', 'campus', 'main', 'fcis', 'fci', 'fcai', 'cse']);
const GENERIC_FIRST_WORDS = new Set(['university', 'institute', 'college', 'school', 'high', 'academy', 'faculty']);
const SHORT_PREFIX_LENGTH = 5;
const INSTITUTION_WORDS = /\b(university|institute|college|academy|polytechnic|iit|nit|iiit|bits)\b/u;

function normalizedWords(text: string): string[] {
  return normalizedCity({ city: text } as RorRecord).split(/[^\p{L}\p{N}]+/u);
}

/**
 * A key that holds exactly one ROR name inside extra words: a faculty or unit before it (`fcis ain shams university`),
 * or after it a country, the campus city, the institution's own acronym, or a unit (`helwan university faculty
 * computer science`). The ROR name must belong to a single education record.
 */
function matchInnerName(key: string, index: RorIndex, countries: ReadonlySet<string>): RorRecord | undefined {
  const words = key.split(' ');
  for (let length = words.length - 1; length >= 2; length -= 1) {
    for (let start = 0; start + length <= words.length; start += 1) {
      if (start > MAX_DROPPED_LEADING_WORDS) break;
      const span = words.slice(start, start + length).join(' ');
      if (!INSTITUTION_WORDS.test(span)) continue;
      const leading = words.slice(0, start);
      const leadingIsUnit = leading.length === 0 || UNIT_WORDS.has(leading[0] ?? '');
      const leadingIsAcronym =
        leading.every((word) => word.length <= SHORT_PREFIX_LENGTH) && !GENERIC_FIRST_WORDS.has(words[start] ?? '');
      if (!leadingIsUnit && !leadingIsAcronym) continue;
      const candidates = index.byName.get(span) ?? [];
      const record = candidates[0];
      if (candidates.length !== 1 || !record?.types.includes('education')) continue;
      const trailing = words.slice(start + length);
      const own = new Set([
        ...normalizedWords(record.city ?? ''),
        ...record.acronyms.map((acronym) =>
          normalizedCity({ city: acronym } as RorRecord).replace(/[^\p{L}\p{N}]+/gu, ''),
        ),
      ]);
      const trailingAllowed =
        trailing.length === 0 ||
        UNIT_WORDS.has(trailing[0] ?? '') ||
        trailing.every((word) => countries.has(word) || own.has(word) || UNIT_WORDS.has(word)) ||
        countries.has(trailing.join(' '));
      if (trailingAllowed) return record;
    }
  }
  return undefined;
}

/** Curated keys in the normalizer's current form, so a new word form in the normalizer cannot orphan an entry. */
const CURATED_BY_KEY = new Map(
  Object.entries(CURATED_KEYS).map(([key, reference]) => [normalizeOrganizationName(key), reference]),
);

/** A family's own name with no campus ("nit", "fast nuces"): it names a whole family, never one institution. */
const FAMILY_KEYS: ReadonlySet<string> = new Set(GROUPS.flatMap((group) => group.keys ?? []));

const UNIQUE_ACRONYM_MIN_LETTERS = 5;

/**
 * An acronym alone is weak evidence: "NIT" is also the acronym of a university in Iraq. A one word key matches by alias
 * or acronym only when it is unique and has at least 5 letters; shorter acronyms need a curated entry or a second word
 * (a city or a country) that another rule checks.
 */
export function acronymIsEnough(key: string, records: readonly RorRecord[]): boolean {
  if (FAMILY_KEYS.has(key)) return false;
  if (key.includes(' ')) return records.length === 1;
  return records.length === 1 && key.length >= UNIQUE_ACRONYM_MIN_LETTERS;
}

/** Matches one normalized Codeforces key to a ROR record, trying the most specific rule first. */
export function matchKey(key: string, index: RorIndex, countries: ReadonlySet<string>): KeyMatch | undefined {
  if (UNMATCHABLE_KEYS.has(key) || FAMILY_KEYS.has(key) || AMBIGUOUS_ACRONYMS.has(key)) return undefined;
  const reviewed = REVIEWED_KEYS.get(key);
  if (reviewed !== undefined) return { record: index.resolve(reviewed), rule: 'reviewed' };
  const curated = CURATED_BY_KEY.get(key);
  if (curated !== undefined) return { record: index.resolve(curated), rule: 'curated' };
  const byName = preferredRecord(index.byName.get(key) ?? []);
  if (byName) return { record: byName, rule: 'name' };
  const withCity = matchNameWithCity(key, index);
  if (withCity) return { record: withCity, rule: 'name-city' };
  const campus = rewriteCampusCity(key);
  if (campus) {
    const record = preferredRecord(index.byName.get(campus) ?? []);
    if (record) return { record, rule: 'campus' };
  }
  const aliasRecords = index.byAlias.get(key) ?? [];
  const byAlias = preferredRecord(aliasRecords);
  if (byAlias && (key.split(' ').length > 1 || acronymIsEnough(key, aliasRecords)))
    return { record: byAlias, rule: 'alias' };
  const acronymRecords = index.byAcronym.get(key) ?? [];
  const onlyRecord = acronymRecords[0];
  if (onlyRecord?.types.includes('education') && acronymIsEnough(key, acronymRecords)) {
    return { record: onlyRecord, rule: 'acronym' };
  }
  const inner = matchInnerName(key, index, countries);
  if (inner) return { record: inner, rule: 'inner' };
  return undefined;
}
