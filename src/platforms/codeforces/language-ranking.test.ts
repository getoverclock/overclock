import { rankLanguages } from './language-ranking';

/** The compiler list of the Codeforces submit form on 2026-12-19, in the form's order. */
const CODEFORCES_OPTIONS: readonly (readonly [string, string])[] = [
  ['43', 'GNU GCC C11 5.1.0'],
  ['54', 'GNU G++17 7.3.0'],
  ['89', 'GNU G++20 13.2 (64 bit, winlibs)'],
  ['91', 'GNU G++23 14.2 (64 bit, msys2)'],
  ['65', 'C# 8, .NET Core 3.1'],
  ['79', 'C# 10, .NET SDK 6.0'],
  ['96', 'C# 13, .NET SDK 9'],
  ['9', 'C# Mono 6.8'],
  ['28', 'D DMD32 v2.105.0'],
  ['97', 'F# 9, .NET SDK 9'],
  ['32', 'Go 1.22.2'],
  ['12', 'Haskell GHC 8.10.1'],
  ['87', 'Java 21 64bit'],
  ['36', 'Java 8 32bit'],
  ['83', 'Kotlin 1.7.20'],
  ['88', 'Kotlin 1.9.21'],
  ['99', 'Kotlin 2.2.0'],
  ['19', 'OCaml 4.02.1'],
  ['3', 'Delphi 7'],
  ['4', 'Free Pascal 3.2.2'],
  ['51', 'PascalABC.NET 3.8.3'],
  ['13', 'Perl 5.20.1'],
  ['6', 'PHP 8.1.7'],
  ['7', 'Python 2.7.18'],
  ['31', 'Python 3.13.2'],
  ['40', 'PyPy 2.7.13 (7.3.0)'],
  ['41', 'PyPy 3.6.9 (7.3.0)'],
  ['70', 'PyPy 3.10 (7.3.15, 64bit)'],
  ['67', 'Ruby 3.2.2'],
  ['75', 'Rust 1.89.0 (2021)'],
  ['98', 'Rust 1.89.0 (2024)'],
  ['20', 'Scala 2.12.8'],
  ['34', 'JavaScript V8 4.8.0'],
  ['55', 'Node.js 15.8.0 (64bit)'],
];

describe('rankLanguages', () => {
  const ranked = rankLanguages(CODEFORCES_OPTIONS);

  it('recommends the best compiler of each main language, in the main order', () => {
    expect(ranked.recommended.map((compiler) => [compiler.language, compiler.name])).toEqual([
      ['C++', 'GNU G++23 14.2 (64 bit, msys2)'],
      ['Rust', 'Rust 1.89.0 (2024)'],
      ['Python', 'PyPy 3.10 (7.3.15, 64bit)'],
      ['Java', 'Java 21 64bit'],
      ['Go', 'Go 1.22.2'],
      ['JavaScript', 'Node.js 15.8.0 (64bit)'],
      ['Kotlin', 'Kotlin 2.2.0'],
      ['C#', 'C# 13, .NET SDK 9'],
      ['C', 'GNU GCC C11 5.1.0'],
    ]);
  });

  it('orders groups by popularity, then the rest alphabetically', () => {
    expect(ranked.groups.map((group) => group.language)).toEqual([
      'C++',
      'Python',
      'Java',
      'Rust',
      'Go',
      'JavaScript',
      'Kotlin',
      'C#',
      'C',
      'D',
      'F#',
      'Haskell',
      'OCaml',
      'Pascal',
      'Perl',
      'PHP',
      'Ruby',
      'Scala',
    ]);
  });

  it('puts the recommended compiler first in its group, then the newest', () => {
    const names = (language: string): string[] =>
      ranked.groups.find((group) => group.language === language)?.compilers.map((compiler) => compiler.name) ?? [];
    expect(names('C++')).toEqual([
      'GNU G++23 14.2 (64 bit, msys2)',
      'GNU G++20 13.2 (64 bit, winlibs)',
      'GNU G++17 7.3.0',
    ]);
    expect(names('Python')).toEqual([
      'PyPy 3.10 (7.3.15, 64bit)',
      'Python 3.13.2',
      'PyPy 3.6.9 (7.3.0)',
      'Python 2.7.18',
      'PyPy 2.7.13 (7.3.0)',
    ]);
    expect(names('C#')).toEqual(['C# 13, .NET SDK 9', 'C# 10, .NET SDK 6.0', 'C# 8, .NET Core 3.1', 'C# Mono 6.8']);
    expect(names('Java')).toEqual(['Java 21 64bit', 'Java 8 32bit']);
    expect(names('Pascal').toSorted()).toEqual(['Delphi 7', 'Free Pascal 3.2.2', 'PascalABC.NET 3.8.3']);
  });

  it('keeps every compiler exactly once in the groups', () => {
    const values = ranked.groups.flatMap((group) => group.compilers.map((compiler) => compiler.value));
    expect(values.toSorted()).toEqual(CODEFORCES_OPTIONS.map(([value]) => value).toSorted());
  });

  it('picks a newer compiler that Codeforces adds later, and never a debug build', () => {
    const { recommended } = rankLanguages([
      ...CODEFORCES_OPTIONS,
      ['100', 'GNU G++26 15.1 (64 bit, msys2)'],
      ['101', 'Clang++26 Diagnostics'],
      ['102', 'Java 25 64bit'],
    ]);
    expect(recommended.find((compiler) => compiler.language === 'C++')?.name).toBe('GNU G++26 15.1 (64 bit, msys2)');
    expect(recommended.find((compiler) => compiler.language === 'Java')?.name).toBe('Java 25 64bit');
  });

  it('falls back to the newest CPython when there is no PyPy 3', () => {
    const { recommended } = rankLanguages([
      ['7', 'Python 2.7.18'],
      ['31', 'Python 3.13.2'],
      ['40', 'PyPy 2.7.13 (7.3.0)'],
    ]);
    expect(recommended.map((compiler) => compiler.name)).toEqual(['Python 3.13.2']);
  });

  it('lists only languages that exist in the form', () => {
    expect(rankLanguages([['31', 'Python 3.13.2']]).groups.map((group) => group.language)).toEqual(['Python']);
  });

  it('matches short names in the search text', () => {
    const cpp = ranked.recommended[0];
    expect(cpp?.searchText).toContain('cpp');
    expect(cpp?.searchText).toContain('g++');
  });
});
