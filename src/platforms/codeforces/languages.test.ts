import { languageKey } from './languages';

describe('languageKey', () => {
  it.each([
    ['GNU G++20 13.2 (64 bit, winlibs)', 'cplusplus'],
    ['Clang++20 Diagnostics', 'cplusplus'],
    ['GNU GCC C11 5.1.0', 'c'],
    ['PyPy 3.10 (7.3.15, 64bit)', 'pypy'],
    ['Python 3.12.1', 'python'],
    ['Java 21 64bit', 'java'],
    ['Kotlin 1.9.21', 'kotlin'],
    ['Rust 1.75.0 (2021)', 'rust'],
    ['Go 1.22.2', 'go'],
    ['Node.js 15.8.0 (64bit)', 'nodejs'],
    ['JavaScript V8 4.8.0', 'javascript'],
    ['C# 10, .NET SDK 6.0', 'csharp'],
    ['F# 7.0', 'fsharp'],
    ['F# 9, .NET SDK 9', 'fsharp'],
    ['C# Mono 6.8', 'csharp'],
    ['Haskell GHC 9.2.5', 'haskell'],
  ])('maps %s to %s', (compiler, key) => {
    expect(languageKey(compiler)).toBe(key);
  });

  it('returns null for unknown compilers', () => {
    expect(languageKey('Befunge')).toBeNull();
    expect(languageKey('PascalABC.NET 3.8.3')).toBeNull();
    expect(languageKey()).toBeNull();
  });
});
