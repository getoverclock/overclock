import type { CodeLanguage } from '@/platforms/codeforces/drafts';
import { compareNewestFirst } from '@/platforms/codeforces/language-ranking';
import { languageKey } from '@/platforms/codeforces/languages';

import { canBeSameCompiler } from './find-sent-submission';
import { type LanguageOption, TAKES_ARCHIVE } from './source-file';

const words = (name: string): string[] => name.toLowerCase().match(/[a-z0-9+#]+/g) ?? [];

/**
 * The value of the option for `wanted`, or null when the page does not offer it. A submission page names a compiler in
 * other words than the form: "C++20 (GCC 13-64)" is "GNU G++20 13.2 (64 bit, winlibs)".
 */
export function optionForLanguage(wanted: CodeLanguage, options: readonly LanguageOption[]): string | null {
  const exact = options.find(([value]) => value === wanted.value) ?? options.find(([, name]) => name === wanted.name);
  if (exact) return exact[0];
  const key = languageKey(wanted.name);
  if (!key) return null;
  const sharedWords = (name: string): number =>
    words(wanted.name).filter((word) => words(name).some((other) => other.startsWith(word))).length;
  return (
    options
      .filter(
        ([, name]) => languageKey(name) === key && canBeSameCompiler(wanted.name, name) && !TAKES_ARCHIVE.test(name),
      )
      .sort(([, a], [, b]) => sharedWords(b) - sharedWords(a) || compareNewestFirst(a, b))[0]?.[0] ?? null
  );
}
