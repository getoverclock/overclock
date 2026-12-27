/** Word forms that mean the same word, so two spellings of one organization get one key. A Map, because a plain object also answers the word `constructor`. */
const WORD_FORMS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    univ: 'university',
    uni: 'university',
    univeristy: 'university',
    univarsity: 'university',
    universty: 'university',
    unversity: 'university',
    universiti: 'university',
    inst: 'institute',
    institue: 'institute',
    instt: 'institute',
    insitute: 'institute',
    insitutions: 'institutions',
    eng: 'engineering',
    info: 'information',
    coll: 'college',
    engg: 'engineering',
    engr: 'engineering',
    natl: 'national',
    intl: 'international',
    tech: 'technology',
    technol: 'technology',
    sci: 'science',
    st: 'saint',
  }),
);

/** Long names of Indian institute systems, written as the short name Codeforces users mostly type. */
const SYSTEM_NAMES: readonly (readonly [RegExp, string])[] = [
  [/\bindian institute of information technology\b/gu, 'iiit'],
  [/\bindian institute of technology\b/gu, 'iit'],
  [/\bnational institute of technology\b/gu, 'nit'],
  [/\bbirla institute of technology and science\b/gu, 'bits'],
  [/\binternational institute of information technology\b/gu, 'iiit'],
];

const DROPPED_WORDS = new Set(['the', 'of', 'and', 'at']);

function isYear(token: string): boolean {
  const year = Number(token);
  return token.length === 4 && year >= 1950 && year <= 2039;
}

/**
 * The key two spellings of one organization share: lower case, accents and punctuation removed, a trailing roll number
 * or year removed, common word forms unified, Indian institute systems shortened (`national institute of technology`
 * to `nit`), and spaces collapsed. A trailing number stays when it is part of the name (`School 57`), unless the
 * original text sets it off with a comma or a dash, is a year, or has 5 or more digits.
 */
export function normalizeOrganizationName(name: string): string {
  let text = name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/&/gu, ' and ');
  for (;;) {
    const separated = /[,\-\u2013\u2014/(]\s*\d+\s*\)?\s*$/u.exec(text);
    if (!separated) break;
    text = text.slice(0, separated.index);
  }
  let tokens = text
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  while (tokens.length > 1) {
    const last = tokens.at(-1) ?? '';
    if (!/^\d+$/u.test(last) || !(isYear(last) || last.length >= 5)) break;
    tokens = tokens.slice(0, -1);
  }
  let joined = tokens.map((token) => WORD_FORMS.get(token) ?? token).join(' ');
  for (const [pattern, short] of SYSTEM_NAMES) joined = joined.replace(pattern, short);
  const words = joined.split(' ').filter((word) => !DROPPED_WORDS.has(word));
  return (words.length > 0 ? words : joined.split(' ')).join(' ').trim();
}

/** The key of a Codeforces option: a name without a letter or digit keeps its lower case text. */
export function organizationKey(name: string): string {
  return normalizeOrganizationName(name) || name.toLowerCase();
}
