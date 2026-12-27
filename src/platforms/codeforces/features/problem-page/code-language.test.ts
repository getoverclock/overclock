import { optionForLanguage } from './code-language';

/** From the form of a contest, 25 December 2026. */
const FORM = [
  ['43', 'GNU GCC C11 5.1.0'],
  ['54', 'GNU G++17 7.3.0'],
  ['89', 'GNU G++20 13.2 (64 bit, winlibs)'],
  ['91', 'GNU G++23 14.2 (64 bit, msys2)'],
  ['87', 'Java 21 64bit'],
  ['36', 'Java 8 32bit'],
  ['7', 'Python 2.7.18'],
  ['31', 'Python 3.13.2'],
  ['40', 'PyPy 2.7.13 (7.3.0)'],
  ['41', 'PyPy 3.6.9 (7.3.0)'],
  ['70', 'PyPy 3.10 (7.3.15, 64bit)'],
  ['75', 'Rust 1.89.0 (2021)'],
  ['98', 'Rust 1.89.0 (2024)'],
] as const;

describe('the option for the language of a draft', () => {
  it.each([
    ['C++23 (GCC 14-64, msys2)', '91'],
    ['C++20 (GCC 13-64)', '89'],
    ['C++17 (GCC 7-32)', '54'],
    ['PyPy 3-64', '70'],
    ['Python 3', '31'],
    ['Python 2', '7'],
    ['Java 21', '87'],
    ['Java 8', '36'],
    ['Rust 2021', '75'],
    ['Rust 2024', '98'],
  ])('is found from the name on a submission page: %s', (name, value) => {
    expect(optionForLanguage({ name }, FORM)).toBe(value);
  });

  it('is the same compiler by its value, and none when the page does not offer the language', () => {
    expect(optionForLanguage({ value: '31', name: 'Python 3.14' }, FORM)).toBe('31');
    expect(optionForLanguage({ value: '83', name: 'Kotlin 1.7.20' }, FORM)).toBeNull();
    expect(optionForLanguage({ name: 'Befunge' }, FORM)).toBeNull();
  });
});
