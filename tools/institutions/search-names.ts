import { normalizeOrganizationName } from '../../src/platforms/codeforces/ratings/organization-names';
import { type RorRecord } from './ror';
import { languagesOf, type WikidataNames } from './wikidata-names';

/** The official names of one institution that a search should know, in the order the size budget keeps them. */
export interface SearchNames {
  /** Acronyms and short native names: `sjtu`, `мгу`, `清华`. Several institutions may share one, and each carries it. */
  readonly acronyms: readonly string[];
  /** The full name in the languages of its country: `清华大学`. */
  readonly native: readonly string[];
  /** Every other official name, English or native, former names included. */
  readonly others: readonly string[];
}

const SCRIPTS_OF_LANGUAGE: Readonly<Record<string, RegExp>> = {
  zh: /\p{Script=Han}/u,
  ja: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,
  ko: /\p{Script=Hangul}/u,
  ru: /\p{Script=Cyrillic}/u,
  uk: /\p{Script=Cyrillic}/u,
  bg: /\p{Script=Cyrillic}/u,
  sr: /\p{Script=Cyrillic}/u,
  mk: /\p{Script=Cyrillic}/u,
  mn: /\p{Script=Cyrillic}/u,
  ar: /\p{Script=Arabic}/u,
  fa: /\p{Script=Arabic}/u,
  ur: /\p{Script=Arabic}/u,
  he: /\p{Script=Hebrew}/u,
  el: /\p{Script=Greek}/u,
  hy: /\p{Script=Armenian}/u,
  ka: /\p{Script=Georgian}/u,
  th: /\p{Script=Thai}/u,
  bn: /\p{Script=Bengali}/u,
  hi: /\p{Script=Devanagari}/u,
  ne: /\p{Script=Devanagari}/u,
};

const LATIN = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]+$/u;
/** `MIPT`, `МИСиС`, `UTokyo`: one word with two capitals. */
const ACRONYM = /^(?=(?:.*\p{Lu}){2})[\p{L}\d&'’.-]{2,10}$/u;
/** `清华`, `東大`: a short name in Chinese characters is what an acronym is elsewhere. */
const SHORT_HAN = /^\p{Script=Han}{2,4}$/u;
const WEB_ADDRESS = /^\S+\.[a-z]{2,}$/u;
const MAX_NAME_LENGTH = 80;

/** Whether a name is Latin or in a script of the institution's own country; ROR also holds names in other languages. */
function isInOwnScript(name: string, country: string | null): boolean {
  if (LATIN.test(name)) return true;
  return languagesOf(country).some((language) => SCRIPTS_OF_LANGUAGE[language.split('-')[0] ?? '']?.test(name));
}

/** The form a search compares: `M.I.T.` is `mit`, not three words. */
function searchKey(name: string): string {
  return normalizeOrganizationName(ACRONYM.test(name) ? name.replaceAll('.', '') : name);
}

/**
 * ROR ids whose Wikidata item has no name in common but was read by hand and is the same institution, mostly with the
 * city added to its label. Refused at the same reading: SRKR Engineering College (ROR links Santhiram Engineering
 * College), PTIT Ho Chi Minh City (the item is the one in Hanoi), Chandigarh Group of Colleges (one of its colleges),
 * CUMT Beijing, Modern Academy and CEFET Rio de Janeiro.
 */
export const REVIEWED_ITEMS: ReadonlySet<string> = new Set([
  '0010jkx06',
  '009m4mk40',
  '00hhr3x36',
  '00se2k293',
  '011109p83',
  '011y2dk77',
  '012835d77',
  '01ccvgc22',
  '01fxvee05',
  '01q4evf45',
  '021f99908',
  '02decng19',
  '02dqehb95',
  '02hqkr514',
  '02jwd3b35',
  '031e6xm45',
  '03anxx281',
  '048rczr65',
  '04bknqa63',
  '04dese585',
  '04e9avw37',
  '04fm9y474',
  '04nwq2r79',
  '0543htw25',
  '05qbzwv83',
]);

/**
 * Whether a Wikidata item and a ROR record share a name. ROR links the item, but a wrong link would give an institution
 * the names of another one, so an item that shares none is used only when `REVIEWED_ITEMS` has it. A name with words
 * added is no proof: "East West University" is in Dhaka, "East-West University Chicago" is not.
 */
export function sharesName(record: RorRecord, wikidata: WikidataNames): boolean {
  const own = new Set([record.name, ...record.labels, ...record.aliases].map(searchKey));
  const names = [...Object.values(wikidata.labels), ...Object.values(wikidata.aliases).flat()];
  return names.some((name) => own.has(searchKey(name)));
}

/** The official names of an institution from its own ROR record and its own Wikidata item, normalized for search. */
export function searchNames(record: RorRecord, wikidata: WikidataNames | undefined): SearchNames {
  const acronyms = new Set<string>();
  const native = new Set<string>();
  const others = new Set<string>();
  const add = (name: string): void => {
    if (WEB_ADDRESS.test(name) || name.length > MAX_NAME_LENGTH || !isInOwnScript(name, record.country)) return;
    const key = searchKey(name);
    if (key.length < 2) return;
    (ACRONYM.test(name) || SHORT_HAN.test(name) ? acronyms : others).add(key);
  };
  for (const acronym of record.acronyms) {
    const key = searchKey(acronym);
    if (key.length >= 2 && isInOwnScript(acronym, record.country)) acronyms.add(key);
  }
  for (const language of languagesOf(record.country)) {
    const label = wikidata?.labels[language];
    if (label) native.add(searchKey(label));
  }
  for (const label of record.labels)
    if (!LATIN.test(label) && isInOwnScript(label, record.country)) native.add(searchKey(label));
  for (const names of Object.values(wikidata?.aliases ?? {})) for (const name of names) add(name);
  for (const alias of record.aliases) add(alias);
  if (wikidata?.labels.en) add(wikidata.labels.en);
  return { acronyms: [...acronyms], native: [...native], others: [...others] };
}
