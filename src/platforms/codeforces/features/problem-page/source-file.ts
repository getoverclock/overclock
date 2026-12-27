import { compareNewestFirst } from '@/platforms/codeforces/language-ranking';

interface FileLanguage {
  /** The Codeforces compiler names that can take the file. A chosen one of them stays. */
  readonly suits: RegExp;
  /** The names to choose from when none is chosen, best kind first; without a match every name that suits counts. */
  readonly best?: readonly RegExp[];
}

const CPP: FileLanguage = { suits: /\+\+/, best: [/^GNU G\+\+/] };
const PASCAL = /pascal|delphi/i;

const LANGUAGE_BY_EXTENSION: Readonly<Record<string, FileLanguage>> = {
  cpp: CPP,
  cc: CPP,
  cxx: CPP,
  c: { suits: /^GNU (?:GCC )?C\d/ },
  // CPython is often too slow for the time limits.
  py: { suits: /^(?:PyPy|Python) 3/, best: [/^PyPy 3.*64 ?bit/, /^PyPy 3/] },
  java: { suits: /^Java \d/ },
  kt: { suits: /^Kotlin/ },
  rs: { suits: /^Rust/ },
  go: { suits: /^Go\b/ },
  js: { suits: /^(?:Node|JavaScript)/, best: [/^Node/] },
  cs: { suits: /^C#/, best: [/\.NET/] },
  fs: { suits: /^F#/ },
  rb: { suits: /^Ruby/ },
  hs: { suits: /^Haskell/ },
  ml: { suits: /^OCaml/ },
  scala: { suits: /^Scala/ },
  d: { suits: /^D\b/ },
  pas: { suits: PASCAL, best: [/^Free Pascal/] },
  dpr: { suits: PASCAL, best: [/^Delphi/] },
  php: { suits: /^PHP/ },
  pl: { suits: /^Perl/ },
  adb: { suits: /^Ada\b/ },
};

/** File types the "Open file" button accepts. */
export const SOURCE_FILE_TYPES = [...Object.keys(LANGUAGE_BY_EXTENSION), 'txt'].map((type) => `.${type}`).join();

/** Compilers that take an archive and no source text. */
export const TAKES_ARCHIVE = /\bzip\b/i;

/** A language option of the submit form: `[value, compiler name]`. */
export type LanguageOption = readonly [value: string, name: string];

/**
 * The language to select after loading `fileName`, or `null` to keep `currentValue`. The current language is kept
 * when it already suits the file. Otherwise the newest compiler wins, by the version in its name.
 */
export function languageForFile(
  fileName: string,
  languages: readonly LanguageOption[],
  currentValue: string,
): string | null {
  const wanted = LANGUAGE_BY_EXTENSION[fileName.split('.').pop()?.toLowerCase() ?? ''];
  if (!wanted) return null;
  const suitable = languages.filter(([, name]) => wanted.suits.test(name) && !TAKES_ARCHIVE.test(name));
  if (suitable.some(([value]) => value === currentValue)) return null;
  const bestKind = wanted.best
    ?.map((kind) => suitable.filter(([, name]) => kind.test(name)))
    .find((compilers) => compilers.length > 0);
  return [...(bestKind ?? suitable)].sort(([, a], [, b]) => compareNewestFirst(a, b))[0]?.[0] ?? null;
}

/**
 * The text of a source file. A file that is neither UTF-8 nor marked as UTF-16 has an encoding that nothing in it
 * names, so its foreign letters stay broken and the person has to hear about it.
 */
export function decodeSourceFile(bytes: ArrayBuffer): { readonly text: string; readonly hasBrokenLetters: boolean } {
  const [first, second] = new Uint8Array(bytes);
  if (first === 0xff && second === 0xfe)
    return { text: new TextDecoder('utf-16le').decode(bytes), hasBrokenLetters: false };
  if (first === 0xfe && second === 0xff)
    return { text: new TextDecoder('utf-16be').decode(bytes), hasBrokenLetters: false };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), hasBrokenLetters: false };
  } catch {
    return { text: new TextDecoder().decode(bytes), hasBrokenLetters: true };
  }
}
