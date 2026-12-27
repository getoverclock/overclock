import submitForm from '@/platforms/codeforces/submit-form-languages.cases.json';

import { decodeSourceFile, languageForFile, type LanguageOption, SOURCE_FILE_TYPES } from './source-file';

const LANGUAGES = submitForm.map(([value = '', name = '']): LanguageOption => [value, name]);
const nameOf = (value: string | null): string | null => LANGUAGES.find(([option]) => option === value)?.[1] ?? null;
const valueOf = (name: string): string => LANGUAGES.find(([, option]) => option === name)?.[0] ?? '';
const CPP_23 = valueOf('GNU G++23 14.2 (64 bit, msys2)');
const JAVA_21 = valueOf('Java 21 64bit');

const PICKS: readonly (readonly [extension: string, compiler: string])[] = [
  ['cpp', 'GNU G++23 14.2 (64 bit, msys2)'],
  ['cc', 'GNU G++23 14.2 (64 bit, msys2)'],
  ['cxx', 'GNU G++23 14.2 (64 bit, msys2)'],
  ['c', 'GNU GCC C11 5.1.0'],
  ['py', 'PyPy 3.10 (7.3.15, 64bit)'],
  ['java', 'Java 21 64bit'],
  ['kt', 'Kotlin 2.2.0'],
  ['rs', 'Rust 1.89.0 (2024)'],
  ['go', 'Go 1.22.2'],
  ['js', 'Node.js 15.8.0 (64bit)'],
  ['cs', 'C# 13, .NET SDK 9'],
  ['fs', 'F# 9, .NET SDK 9'],
  ['rb', 'Ruby 3.2.2'],
  ['hs', 'Haskell GHC 8.10.1'],
  ['ml', 'OCaml 4.02.1'],
  ['scala', 'Scala 2.12.8'],
  ['d', 'D DMD32 v2.105.0'],
  ['pas', 'Free Pascal 3.2.2'],
  ['dpr', 'Delphi 7'],
  ['php', 'PHP 8.1.7'],
  ['pl', 'Perl 5.20.1'],
  ['adb', 'Ada GNAT 4'],
];

describe('languageForFile', () => {
  it.each(PICKS)('selects the newest compiler for .%s', (extension, compiler) => {
    const current = compiler.startsWith('GNU G++') ? JAVA_21 : CPP_23;
    expect(nameOf(languageForFile(`Main.${extension.toUpperCase()}`, LANGUAGES, current))).toBe(compiler);
    expect(nameOf(languageForFile(`a.${extension}`, LANGUAGES.toReversed(), current))).toBe(compiler);
  });

  it('knows every file type the button accepts, but .txt', () => {
    expect(SOURCE_FILE_TYPES.split(',')).toEqual([...PICKS.map(([extension]) => `.${extension}`), '.txt']);
  });

  it.each([
    ['a.py', 'PyPy 3.11 (7.3.20, 64bit)'],
    ['a.kt', 'Kotlin 2.10.0'],
    ['a.cs', 'C# 14, .NET SDK 10'],
    ['a.cpp', 'GNU G++26 15.1 (64 bit, msys2)'],
    ['a.js', 'Node.js 24.1.0 (64bit)'],
  ])('takes a compiler that Codeforces adds later: %s', (file, added) => {
    expect(languageForFile(file, [...LANGUAGES, ['999', added]], valueOf('Go 1.22.2'))).toBe('999');
  });

  it('takes no debug build, no 32 bit PyPy and no Mono over a better one', () => {
    const added: LanguageOption[] = [
      ['901', 'GNU G++29 Diagnostics'],
      ['902', 'PyPy 3.99 (32bit)'],
      ['903', 'C# Mono 99'],
      ['904', 'Java 99 ZIP'],
    ];
    const pick = (file: string) => nameOf(languageForFile(file, [...added, ...LANGUAGES], valueOf('Go 1.22.2')));
    expect(['a.cpp', 'a.py', 'a.cs', 'a.java'].map(pick)).toEqual([
      'GNU G++23 14.2 (64 bit, msys2)',
      'PyPy 3.10 (7.3.15, 64bit)',
      'C# 13, .NET SDK 9',
      'Java 21 64bit',
    ]);
  });

  it.each([
    ['a.cpp', 'GNU G++17 7.3.0'],
    ['a.py', 'Python 3.13.2'],
    ['a.kt', 'Kotlin 1.7.20'],
    ['a.cs', 'C# Mono 6.8'],
    ['a.js', 'JavaScript V8 4.8.0'],
    ['a.pas', 'PascalABC.NET 3.8.3'],
    ['a.dpr', 'Free Pascal 3.2.2'],
  ])('keeps the current language when it already suits the file: %s', (file, current) => {
    expect(languageForFile(file, LANGUAGES, valueOf(current))).toBeNull();
  });

  it('does not keep a compiler that takes an archive', () => {
    expect(nameOf(languageForFile('A.java', LANGUAGES, valueOf('Java 8 ZIP')))).toBe('Java 21 64bit');
  });

  it('keeps the current language for unknown extensions or missing compilers', () => {
    expect(languageForFile('notes.txt', LANGUAGES, CPP_23)).toBeNull();
    expect(languageForFile('README', LANGUAGES, CPP_23)).toBeNull();
    expect(languageForFile('main.rs', [[CPP_23, 'GNU G++23 14.2 (64 bit, msys2)']], CPP_23)).toBeNull();
  });
});

describe('decodeSourceFile', () => {
  const bytes = (...codes: number[]): ArrayBuffer => Uint8Array.from(codes).buffer;

  it.each([
    ['UTF-8', bytes(0xd0, 0x94), 'Д'],
    ['UTF-8 with a mark', bytes(0xef, 0xbb, 0xbf, 0x61), 'a'],
    ['UTF-16 with a mark, low byte first', bytes(0xff, 0xfe, 0x14, 0x04), 'Д'],
    ['UTF-16 with a mark, high byte first', bytes(0xfe, 0xff, 0x04, 0x14), 'Д'],
  ])('reads %s', (_, file, text) => {
    expect(decodeSourceFile(file)).toEqual({ text, hasBrokenLetters: false });
  });

  it('says when a file of another encoding has letters that it cannot read', () => {
    expect(decodeSourceFile(bytes(0x61, 0xc4, 0xc0))).toEqual({ text: 'a\ufffd\ufffd', hasBrokenLetters: true });
  });
});
