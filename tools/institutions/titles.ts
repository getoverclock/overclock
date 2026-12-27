import { normalizeOrganizationName } from '../../src/platforms/codeforces/ratings/organization-names';
import { FAMILY_SHORT_NAMES } from './groups';
import reviewedTitles from './reviewed-titles.json';
import { type RorRecord } from './ror';
import { languagesOf, type WikidataNames } from './wikidata-names';

/**
 * Titles chosen by a person, by institution id: the name students say, when it is not the official name or an acronym
 * that the rule in `titleOf` takes by itself. Every word must come from a ROR or Wikidata name of the institution, its
 * city or its country name, so a user's typo or a faculty cannot come in ("Universidade Feredal", "Fci ...").
 */
export const REVIEWED_TITLES: Readonly<Record<string, string>> = reviewedTitles;

const SYSTEM_PREFIXES: readonly (readonly [RegExp, string])[] = [
  [/^Indian Institute of Information Technology,? (?:Design and Manufacturing,? )?/iu, 'IIIT '],
  [/^International Institute of Information Technology,? /iu, 'IIIT '],
  [/^Indian Institute of Technology,? /iu, 'IIT '],
  [/^National Institute of Technology,? /iu, 'NIT '],
  [/^University of California,? /iu, 'UC '],
  [/^HSE University, /u, 'HSE '],
  [/^National University of Computer and Emerging Sciences, /u, 'FAST NUCES '],
  [/^Vellore Institute of Technology, /u, 'VIT '],
];

/** A share of an institution's users that shows its people call it by the acronym. */
const ACRONYM_MIN_SHARE = 0.4;
const ACRONYM_MIN_LETTERS = 3;
/** Without the brackets Wikidata adds to tell namesakes apart. */
const LATIN_NAME = /^[\p{Lu}\d][\p{Script=Latin}\d &.,'’"-]*$/u;

export interface TitleContext {
  readonly family: string | null;
  readonly wikidata: WikidataNames | undefined;
  /** Users of a normalized name, for names that belong to this institution. */
  readonly usersOf: (key: string) => number;
  readonly users: number;
  /** Whether another institution of the dataset has the same acronym. */
  readonly isShared: (acronym: string) => boolean;
}

/**
 * The title a row shows when it is not the ROR name, or null. It is always a name an official source gives: a reviewed
 * title, "<family> <campus>", or the ROR acronym or Wikidata label (English or the country's own) when more people type that than the ROR
 * name. User spellings only choose between official names; they are never shown, because many hold a typo or a faculty.
 */
export function titleOf(record: RorRecord, context: TitleContext): string | null {
  const title = chooseTitle(record, context);
  return title === record.name ? null : title;
}

function chooseTitle(record: RorRecord, { family, wikidata, usersOf, users, isShared }: TitleContext): string | null {
  const byHand =
    (FAMILY_SHORT_NAMES[record.id] ?? FAMILY_SHORT_NAMES[record.name])?.short ?? REVIEWED_TITLES[record.id];
  if (byHand !== undefined) return byHand;
  if (family !== null) {
    for (const [prefix, short] of SYSTEM_PREFIXES) {
      if (prefix.test(record.name))
        return record.name
          .replace(prefix, short)
          .replace(/\s+Campus$/u, '')
          .trim();
    }
    return null;
  }
  const nameUsers = usersOf(normalizeOrganizationName(record.name));
  const acronym = record.acronyms
    .map((candidate) => candidate.trim())
    .filter((candidate) => /^[\p{Script=Latin}\d][\p{Script=Latin}\d &().'’/-]*$/u.test(candidate))
    .filter((candidate) => normalizeOrganizationName(candidate).length >= ACRONYM_MIN_LETTERS && !isShared(candidate))
    .map((candidate) => ({ candidate, users: usersOf(normalizeOrganizationName(candidate)) }))
    .sort((a, b) => b.users - a.users)[0];
  if (acronym && acronym.users > nameUsers && acronym.users >= ACRONYM_MIN_SHARE * users) return acronym.candidate;
  const label = ['en', ...languagesOf(record.country)]
    .flatMap((language) => wikidata?.labels[language] ?? [])
    .filter((candidate) => LATIN_NAME.test(candidate))
    .map((candidate) => ({ candidate, users: usersOf(normalizeOrganizationName(candidate)) }))
    .sort((a, b) => b.users - a.users)[0];
  return label && label.users > nameUsers ? label.candidate : null;
}

/** The words of a title that no official name holds, in full or as its initials; empty for a sound title. */
export function unofficialWords(title: string, record: RorRecord, wikidata: WikidataNames | undefined): string[] {
  const names = [
    record.name,
    ...record.labels,
    ...record.aliases,
    ...record.acronyms,
    ...Object.values(wikidata?.labels ?? {}),
    ...Object.values(wikidata?.aliases ?? {}).flat(),
    record.city ?? '',
  ].map((name) => normalizeOrganizationName(name).split(' '));
  const official = new Set(names.flat());
  const initials = names.map((words) => words.map((word) => word[0]).join(''));
  return normalizeOrganizationName(title)
    .split(' ')
    .filter((word) => !official.has(word) && !initials.some((letters) => word.length > 2 && letters.includes(word)));
}
