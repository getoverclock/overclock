import { el } from '@/core/dom/create-element';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';

/** Icon file names in `public/languages`, without the `.svg` extension. */
export type LanguageKey =
  | 'pypy'
  | 'python'
  | 'cplusplus'
  | 'c'
  | 'kotlin'
  | 'java'
  | 'rust'
  | 'go'
  | 'nodejs'
  | 'javascript'
  | 'csharp'
  | 'fsharp'
  | 'haskell'
  | 'ocaml'
  | 'ruby'
  | 'php'
  | 'scala'
  | 'perl';

/** Matchers in priority order: the first one that matches the Codeforces compiler name wins. */
const LANGUAGE_MATCHERS: readonly (readonly [LanguageKey, (name: string) => boolean])[] = [
  ['pypy', (n) => n.includes('pypy')],
  ['python', (n) => n.includes('python')],
  ['cplusplus', (n) => /g\+\+|c\+\+|clang\+\+|msvc/.test(n)],
  // C# names start with "C#", which the C pattern would also match.
  ['csharp', (n) => n.includes('c#')],
  ['c', (n) => /^gnu c|gcc c|^c11|^c\b/.test(n)],
  ['kotlin', (n) => n.includes('kotlin')],
  ['java', (n) => /java\b|java \d|java\d/.test(n)],
  ['rust', (n) => n.includes('rust')],
  ['go', (n) => /^go\b|go \d/.test(n)],
  ['nodejs', (n) => n.includes('node')],
  ['javascript', (n) => /javascript|v8/.test(n)],
  ['fsharp', (n) => n.includes('f#')],
  ['haskell', (n) => n.includes('haskell')],
  ['ocaml', (n) => n.includes('ocaml')],
  ['ruby', (n) => n.includes('ruby')],
  ['php', (n) => n.includes('php')],
  ['scala', (n) => /\bscala\b/.test(n)],
  ['perl', (n) => n.includes('perl')],
];

/** Maps a Codeforces compiler name such as "GNU G++20 13.2" to a language key, or `null` when unknown. */
export function languageKey(compilerName = ''): LanguageKey | null {
  const name = compilerName.toLowerCase();
  return LANGUAGE_MATCHERS.find(([, matches]) => matches(name))?.[0] ?? null;
}

/** An `<img>` with the language logo for a compiler name, or `null` when there is no logo. */
export function languageIcon(compilerName: string, large = false): HTMLImageElement | null {
  const key = languageKey(compilerName);
  if (!key) return null;
  return el('img', {
    class: `oc-lang-ico${large ? ' is-lg' : ''}`,
    src: extensionUrl(`/languages/${key}.svg`),
    alt: '',
    'data-lang': key,
    loading: 'lazy',
  });
}
