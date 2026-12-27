import { compilerShortNames } from './language-short-name';

/** Every `select[name=programTypeId]` option text on the lab's saved Codeforces pages (problem, submit, custom test). */
const CODEFORCES_OPTIONS = [
  'GNU GCC C11 5.1.0',
  'GNU G++17 7.3.0',
  'GNU G++20 13.2 (64 bit, winlibs)',
  'GNU G++23 14.2 (64 bit, msys2)',
  'C# 8, .NET Core 3.1',
  'C# 10, .NET SDK 6.0',
  'C# 13, .NET SDK 9',
  'C# Mono 6.8',
  'D DMD32 v2.105.0',
  'F# 9, .NET SDK 9',
  'Go 1.22.2',
  'Haskell GHC 8.10.1',
  'Java 21 64bit',
  'Java 8 32bit',
  'Kotlin 1.7.20',
  'Kotlin 1.9.21',
  'Kotlin 2.2.0',
  'OCaml 4.02.1',
  'Delphi 7',
  'Free Pascal 3.2.2',
  'PascalABC.NET 3.8.3',
  'Perl 5.20.1',
  'PHP 8.1.7',
  'Python 2.7.18',
  'Python 3.13.2',
  'PyPy 2.7.13 (7.3.0)',
  'PyPy 3.6.9 (7.3.0)',
  'PyPy 3.10 (7.3.15, 64bit)',
  'Ruby 3.2.2',
  'Rust 1.89.0 (2021)',
  'Rust 1.89.0 (2024)',
  'Scala 2.12.8',
  'JavaScript V8 4.8.0',
  'Node.js 15.8.0 (64bit)',
  'ActiveTcl 8.5',
  'Io-2008-01-07 (Win32)',
  'Pike 7.8',
  'Befunge',
  'OpenCobol 1.0',
  'Factor',
  'Secret_171',
  'Roco',
  'Ada GNAT 4',
  'Mysterious Language',
  'FALSE',
  'Picat 0.9',
  'J',
  'Microsoft Q#',
  'Text',
  'UnknownX',
  'Secret 2021',
  'GNU C++11 5 ZIP',
  'Java 8 ZIP',
];

/** Compilers that share a language and version with another one in the same list. */
const LOOK_ALIKE_OPTIONS = [
  'GNU G++20 13.2 (64 bit, winlibs)',
  'Clang++20 Diagnostics',
  'GNU G++17 7.3.0',
  'GNU G++17 9.2.0 (64 bit, msys 2)',
  'Clang++17 Diagnostics',
  'Microsoft Visual C++ 2017',
  'Microsoft Visual C++ 2010',
  'Rust 1.75.0 (2021)',
  'Rust 1.89.0 (2021)',
];

function shortForm(list: readonly string[], text: string): string | undefined {
  const short = compilerShortNames(list).get(text);
  return short && `${short.language} / ${short.version}`;
}

describe('compilerShortNames', () => {
  it.each([
    ['GNU G++23 14.2 (64 bit, msys2)', 'C++ / 23'],
    ['GNU GCC C11 5.1.0', 'C / 11'],
    ['Python 3.13.2', 'Python / 3.13'],
    ['PyPy 3.10 (7.3.15, 64bit)', 'PyPy / 3.10'],
    ['Java 21 64bit', 'Java / 21'],
    ['Kotlin 2.2.0', 'Kotlin / 2.2'],
    ['Rust 1.89.0 (2024)', 'Rust / 2024'],
    ['Go 1.22.2', 'Go / 1.22'],
    ['C# 13, .NET SDK 9', 'C# / 13'],
    ['Node.js 15.8.0 (64bit)', 'Node.js / 15.8'],
    ['Java 8 32bit', 'Java / 8 32bit'],
    ['Java 8 ZIP', 'Java / 8 ZIP'],
  ])('shortens %s to %s', (text, expected) => {
    expect(shortForm(CODEFORCES_OPTIONS, text)).toBe(expected);
  });

  it.each([
    ['GNU G++20 13.2 (64 bit, winlibs)', 'C++ / 20'],
    ['Clang++20 Diagnostics', 'C++ / 20 Clang'],
    ['GNU G++17 7.3.0', 'C++ / 17 7.3.0'],
    ['Microsoft Visual C++ 2017', 'C++ / MSVC 2017'],
    ['Rust 1.75.0 (2021)', 'Rust / 2021 1.75.0'],
  ])('tells look-alike %s apart as %s', (text, expected) => {
    expect(shortForm(LOOK_ALIKE_OPTIONS, text)).toBe(expected);
  });

  it.each([
    ['Codeforces options', CODEFORCES_OPTIONS],
    ['look-alike options', LOOK_ALIKE_OPTIONS],
  ])('gives the %s unique short forms with a language name', (_, list) => {
    const shortNames = [...compilerShortNames(list).values()];
    const forms = shortNames.map(({ language, version }) => `${language} ${version}`);
    expect(forms.filter((form, i) => forms.indexOf(form) !== i)).toEqual([]);
    expect(shortNames.filter(({ language }) => !language.trim())).toEqual([]);
  });

  it('has no short form for an option no rule knows, so the trigger shows the full text', () => {
    for (const text of ['Befunge', 'Microsoft Q#', 'PascalABC.NET 3.8.3', 'Secret 2021', 'Text'])
      expect(compilerShortNames(CODEFORCES_OPTIONS).has(text)).toBe(false);
  });

  it('keeps every short form on the language its option names', () => {
    for (const [text, { language }] of compilerShortNames([...CODEFORCES_OPTIONS, ...LOOK_ALIKE_OPTIONS]))
      expect(text.replace(/G\+\+|Clang\+\+/, 'C++')).toContain(language);
  });
});
