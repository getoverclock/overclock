import { type LanguageKey, languageKey } from './languages';

/** One compiler of the Codeforces submit form, ready to show in the language picker. */
export interface RankedCompiler {
  /** Codeforces' `programTypeId`. */
  readonly value: string;
  readonly name: string;
  /** The language family, such as "C++" or "Python". */
  readonly language: string;
  /** Lowercase text the picker's search matches against: compiler name, language and common short names. */
  readonly searchText: string;
}

/** All compilers of one language family, best first. */
export interface LanguageGroup {
  readonly language: string;
  /** Logo of the family, or `null` when none exists. */
  readonly logo: LanguageKey | null;
  readonly compilers: readonly RankedCompiler[];
}

/** The picker's two sections: one best compiler per main language, then every compiler grouped by language. */
export interface RankedLanguages {
  readonly recommended: readonly RankedCompiler[];
  readonly groups: readonly LanguageGroup[];
}

interface Family {
  readonly language: string;
  readonly keys: readonly LanguageKey[];
  readonly aliases: string;
  /** Compilers the recommended pick prefers, when any exist. */
  readonly preferForRecommended?: (name: string, key: LanguageKey | null) => boolean;
}

/** Main languages, in the popularity order of the "All languages" section. */
const MAIN_FAMILIES: readonly Family[] = [
  { language: 'C++', keys: ['cplusplus'], aliases: 'cpp c++ g++', preferForRecommended: (n) => /^gnu g\+\+/i.test(n) },
  {
    language: 'Python',
    keys: ['pypy', 'python'],
    aliases: 'py pypy python',
    // PyPy 3 is the usual competitive programming choice: CPython is often too slow for the time limits.
    preferForRecommended: (n, key) => key === 'pypy' && /pypy 3/i.test(n),
  },
  { language: 'Java', keys: ['java'], aliases: 'java', preferForRecommended: (n) => /64 ?bit/i.test(n) },
  { language: 'Rust', keys: ['rust'], aliases: 'rs rust' },
  { language: 'Go', keys: ['go'], aliases: 'go golang' },
  {
    language: 'JavaScript',
    keys: ['nodejs', 'javascript'],
    aliases: 'js node javascript',
    preferForRecommended: (_n, key) => key === 'nodejs',
  },
  { language: 'Kotlin', keys: ['kotlin'], aliases: 'kt kotlin' },
  { language: 'C#', keys: ['csharp'], aliases: 'cs csharp c# .net' },
  { language: 'C', keys: ['c'], aliases: 'c gcc' },
];

/** Order of the "Recommended" section. */
const RECOMMENDED_ORDER: readonly string[] = ['C++', 'Rust', 'Python', 'Java', 'Go', 'JavaScript', 'Kotlin', 'C#', 'C'];

const OTHER_FAMILY_NAMES: Readonly<Partial<Record<LanguageKey, string>>> = {
  fsharp: 'F#',
  haskell: 'Haskell',
  ocaml: 'OCaml',
  ruby: 'Ruby',
  php: 'PHP',
  scala: 'Scala',
  perl: 'Perl',
};

/** Debug builds and archive variants, never the best pick of a language. */
const SPECIAL_VARIANT = /diagnostics|\bzip\b/i;

/** Version numbers in a compiler name, in reading order, without the 32 or 64 bit marker. */
function versionNumbers(name: string): number[] {
  return [...name.replace(/\b(32|64) ?bit\b/gi, '').matchAll(/\d+/g)].map((match) => Number(match[0]));
}

/** Sorts newer compilers first: regular builds before special variants, then by version, then 64 bit before 32 bit. */
export function compareNewestFirst(a: string, b: string): number {
  const variant = Number(SPECIAL_VARIANT.test(a)) - Number(SPECIAL_VARIANT.test(b));
  if (variant) return variant;
  const versionsA = versionNumbers(a);
  const versionsB = versionNumbers(b);
  for (let i = 0; i < Math.max(versionsA.length, versionsB.length); i++) {
    const diff = (versionsB[i] ?? -1) - (versionsA[i] ?? -1);
    if (diff) return diff;
  }
  return Number(/64 ?bit/i.test(b)) - Number(/64 ?bit/i.test(a));
}

/** The family name for a compiler no main family claims, such as "Pascal" or "D". */
function otherFamilyName(name: string, key: LanguageKey | null): string {
  if (key) return OTHER_FAMILY_NAMES[key] ?? key;
  if (/pascal|delphi/i.test(name)) return 'Pascal';
  const words: string[] = [];
  for (const word of name.split(/\s+/)) {
    if (/\d|\(/.test(word)) break;
    words.push(word);
  }
  return words.join(' ') || name;
}

/** Ranks the submit form's compilers for the language picker. Version numbers come from the names, so new compilers rank without code changes. */
export function rankLanguages(options: readonly (readonly [value: string, name: string])[]): RankedLanguages {
  const byFamily = new Map<string, { family: Family | null; logo: LanguageKey | null; compilers: RankedCompiler[] }>();
  for (const [value, name] of options) {
    const key = languageKey(name);
    const family = MAIN_FAMILIES.find((candidate) => key !== null && candidate.keys.includes(key)) ?? null;
    const language = family?.language ?? otherFamilyName(name, key);
    const entry = byFamily.get(language) ?? { family, logo: family?.keys[0] ?? key, compilers: [] };
    entry.compilers.push({
      value,
      name,
      language,
      searchText: `${name} ${language} ${family?.aliases ?? ''}`.toLowerCase(),
    });
    byFamily.set(language, entry);
  }

  const best = new Map<string, RankedCompiler>();
  for (const [language, { family, compilers }] of byFamily) {
    const regular = compilers.filter((compiler) => !SPECIAL_VARIANT.test(compiler.name));
    const preferred = family?.preferForRecommended
      ? regular.filter((compiler) => family.preferForRecommended?.(compiler.name, languageKey(compiler.name)))
      : [];
    const pool = preferred.length ? preferred : regular.length ? regular : compilers;
    const top = [...pool].sort((a, b) => compareNewestFirst(a.name, b.name))[0];
    if (top) best.set(language, top);
  }

  const mainOrder = MAIN_FAMILIES.map((family) => family.language);
  const groups = [...byFamily.entries()]
    .sort(([a], [b]) => {
      const rankA = mainOrder.indexOf(a);
      const rankB = mainOrder.indexOf(b);
      if (rankA >= 0 || rankB >= 0) return (rankA < 0 ? Infinity : rankA) - (rankB < 0 ? Infinity : rankB);
      return a.localeCompare(b);
    })
    .map(([language, { logo, compilers }]): LanguageGroup => {
      const top = best.get(language);
      const rest = compilers.filter((compiler) => compiler !== top).sort((a, b) => compareNewestFirst(a.name, b.name));
      return { language, logo, compilers: top ? [top, ...rest] : rest };
    });

  const recommended = RECOMMENDED_ORDER.map((language) => best.get(language)).filter(
    (compiler) => compiler !== undefined,
  );
  return { recommended, groups };
}
