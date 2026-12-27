/** A Codeforces compiler option in short form for the language picker's trigger, such as C++ with version 23. */
export interface CompilerShortName {
  readonly language: string;
  readonly version: string;
}

interface ShortNameRule {
  readonly pattern: RegExp;
  readonly language: string;
  readonly versionPrefix?: string;
  /** The word that tells this compiler from another one with the same language and version. */
  readonly compilerWord?: string;
}

/** Each pattern's first group is the version; the first rule that matches wins. An option no rule matches has no short form. */
const SHORT_NAME_RULES: readonly ShortNameRule[] = [
  { pattern: /^GNU G\+\+(\d+)\b/, language: 'C++' },
  { pattern: /^GNU C\+\+(\d+)\b/, language: 'C++' },
  { pattern: /^Clang\+\+(\d+)\b/, language: 'C++', compilerWord: 'Clang' },
  { pattern: /^(?:Microsoft Visual C\+\+|MS C\+\+) (\d{4})\b/, language: 'C++', versionPrefix: 'MSVC' },
  { pattern: /^GNU GCC C(\d+)\b/, language: 'C' },
  { pattern: /^GNU C(\d+)\b/, language: 'C' },
  { pattern: /^C# Mono (\d+(?:\.\d+)?)/, language: 'C#', versionPrefix: 'Mono' },
  { pattern: /^C# (\d+)\b/, language: 'C#' },
  { pattern: /^F# (\d+)\b/, language: 'F#' },
  { pattern: /^PyPy (\d+\.\d+)/, language: 'PyPy' },
  { pattern: /^Python (\d+\.\d+)/, language: 'Python' },
  { pattern: /^Java (\d+)\b/, language: 'Java' },
  { pattern: /^Kotlin (\d+\.\d+)/, language: 'Kotlin' },
  { pattern: /^Rust \d+(?:\.\d+)* \((\d{4})\)/, language: 'Rust' },
  { pattern: /^Rust (\d+\.\d+)/, language: 'Rust' },
  { pattern: /^Go (\d+\.\d+)/, language: 'Go' },
  { pattern: /^Node\.js (\d+\.\d+)/, language: 'Node.js' },
  { pattern: /^JavaScript V8 (\d+\.\d+)/, language: 'JavaScript', versionPrefix: 'V8' },
  { pattern: /^Haskell GHC (\d+\.\d+)/, language: 'Haskell' },
  { pattern: /^OCaml (\d+\.\d+)/, language: 'OCaml' },
  { pattern: /^Ruby (\d+\.\d+)/, language: 'Ruby' },
  { pattern: /^PHP (\d+\.\d+)/, language: 'PHP' },
  { pattern: /^Perl (\d+\.\d+)/, language: 'Perl' },
  { pattern: /^Scala (\d+\.\d+)/, language: 'Scala' },
  { pattern: /^D DMD32 v(\d+\.\d+)/, language: 'D' },
  { pattern: /^Free Pascal (\d+\.\d+)/, language: 'Pascal' },
  { pattern: /^Delphi (\d+)\b/, language: 'Delphi' },
];

interface ParsedOption extends CompilerShortName {
  readonly text: string;
  readonly compilerWord?: string;
}

function parseOption(text: string): ParsedOption | null {
  for (const rule of SHORT_NAME_RULES) {
    const version = rule.pattern.exec(text)?.[1];
    if (version === undefined) continue;
    return {
      text,
      language: rule.language,
      version: rule.versionPrefix ? `${rule.versionPrefix} ${version}` : version,
      ...(rule.compilerWord ? { compilerWord: rule.compilerWord } : {}),
    };
  }
  return null;
}

function groupBySameShortForm(parsed: readonly ParsedOption[]): ParsedOption[][] {
  const groups = new Map<string, ParsedOption[]>();
  for (const option of parsed) {
    const key = `${option.language}\n${option.version}`;
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  return [...groups.values()];
}

function wordsOf(text: string): string[] {
  return text.split(/[\s,()]+/).filter(Boolean);
}

/** The first word of the option's own text that no other option in the group has, such as "ZIP" in "Java 8 ZIP". */
function withFirstWordNoTwinHas(option: ParsedOption, twins: readonly ParsedOption[]): ParsedOption {
  const twinWords = new Set(twins.filter((twin) => twin !== option).flatMap((twin) => wordsOf(twin.text)));
  const word = wordsOf(option.text).find((candidate) => !twinWords.has(candidate));
  return word ? { ...option, version: `${option.version} ${word}` } : option;
}

/**
 * Short forms for a whole option list, keyed by option text. When two options would get the same short form, the
 * version gains the word that tells them apart ("20 Clang"); options that stay alike, and options no rule knows,
 * have no entry and show their full text.
 */
export function compilerShortNames(optionTexts: readonly string[]): Map<string, CompilerShortName> {
  let parsed = optionTexts.map(parseOption).filter((option) => option !== null);
  parsed = groupBySameShortForm(parsed).flatMap((group) =>
    group.length > 1
      ? group.map((option) =>
          option.compilerWord ? { ...option, version: `${option.version} ${option.compilerWord}` } : option,
        )
      : group,
  );
  parsed = groupBySameShortForm(parsed).flatMap((group) =>
    group.length > 1 ? group.map((option) => withFirstWordNoTwinHas(option, group)) : group,
  );
  const unique = groupBySameShortForm(parsed).filter((group) => group.length === 1);
  return new Map(unique.flat().map(({ text, language, version }) => [text, { language, version }]));
}
