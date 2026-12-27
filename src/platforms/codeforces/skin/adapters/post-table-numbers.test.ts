import { describe, expect, it } from 'vitest';

import { MOST_GROWTH, timeByLength } from '@@/tools/test-setup/time-growth';

import { isPlainNumberTex } from './post-table-numbers';

describe('isPlainNumberTex', () => {
  it('takes figures as plain numbers', () => {
    for (const tex of ['500', ' 2750 ', '1 000', '2.5', '-3', '1,000']) expect(isPlainNumberTex(tex)).toBe(true);
  });

  it('refuses a long run of spaces in time that does not grow faster than the run', () => {
    const textOf = (length: number): string => `1${' '.repeat(length)}x`;
    expect(isPlainNumberTex(textOf(128_000))).toBe(false);
    const { growth, ms } = timeByLength(128_000, (length) => {
      const text = textOf(length);
      return () => isPlainNumberTex(text);
    });
    expect(growth).toBeLessThan(MOST_GROWTH);
    expect(ms).toBeLessThan(1000);
  });

  it('keeps real math as math', () => {
    for (const tex of ['n', '10^9', '2 \\cdot 10^5', 'O(n)', '', '\\le 5']) expect(isPlainNumberTex(tex)).toBe(false);
  });
});
