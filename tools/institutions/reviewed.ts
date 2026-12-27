import { institutionOfSharedAcronym, type SharedAcronym } from './acronym-rule';
import acronyms from './ambiguous-acronyms.json';
import extraInstitutions from './extra-institutions.json';
import reviewedKeys from './reviewed-keys.json';
import { type RorRecord } from './ror';

/**
 * Institutions that ROR does not list, taken from Wikidata (id `Q…`) or from their own website (id `x-…`). They match
 * only through `reviewed-keys.json`, because their names were not checked against ROR for a second owner.
 */
export const EXTRA_RECORDS: readonly RorRecord[] = extraInstitutions.map((extra) => ({
  ...extra,
  labels: [],
  aliases: [],
}));

interface ReviewedAcronym extends SharedAcronym {
  readonly reason: string;
  /** A person's decision instead of the rule. */
  readonly byHand?: { readonly institution: string | null };
}

/** The bare acronyms that institutions in several countries have, by normalized key. */
export const SHARED_ACRONYMS: ReadonlyMap<string, ReviewedAcronym> = new Map(Object.entries<ReviewedAcronym>(acronyms));

const decisions = [...SHARED_ACRONYMS].map(([key, acronym]) => ({
  key,
  candidates: Object.keys(acronym.candidates),
  institution: acronym.byHand ? acronym.byHand.institution : institutionOfSharedAcronym(acronym),
}));

/**
 * The shared acronyms that join no institution, with the ids of the candidates. The row keeps its own name and is a key
 * of none; every candidate in the dataset has the acronym as an alias.
 */
export const AMBIGUOUS_ACRONYMS: ReadonlyMap<string, readonly string[]> = new Map(
  decisions.filter(({ institution }) => institution === null).map(({ key, candidates }) => [key, candidates]),
);

/** The shared acronyms that join one institution. */
export const DECIDED_ACRONYMS: ReadonlyMap<string, string> = new Map(
  decisions.flatMap(({ key, institution }) => (institution === null ? [] : [[key, institution] as const])),
);

/**
 * Codeforces keys (after `normalizeOrganizationName`) matched outside the automatic rules, to a ROR id or an extra
 * record. `read`: a person or agent read the members' countries and the candidates. `exactName`: the key equals one
 * Wikidata or ROR name that a single country uses, and the list was skimmed.
 */
export const REVIEWED_KEYS: ReadonlyMap<string, string> = new Map([
  ...Object.entries({ ...reviewedKeys.exactName, ...reviewedKeys.read }),
  ...DECIDED_ACRONYMS,
]);
