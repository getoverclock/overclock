import { describe, expect, it } from 'vitest';

import { MOST_GROWTH, timeByLength } from './time-growth';

const LENGTH = 64 * 1024;
const textOf = (length: number): string => 'a '.repeat(length / 2);

/** Looks at the text to its end from every `step`-th sign, as a pass does that looks for a close from every mark. */
function readFromEveryMark(text: string, step: number): number {
  let seen = 0;
  for (let from = 0; from < text.length; from += step) if (text.includes('b', from)) seen++;
  return seen;
}

describe('timeByLength', () => {
  it('stays under the limit when the time follows the length', () => {
    const { growth } = timeByLength(LENGTH, (length) => () => textOf(length).split(' ').reverse());
    expect(growth).toBeLessThan(MOST_GROWTH);
  });

  it('shows code that is slower by the same factor at every length in the time, and not in the growth', () => {
    const readTimes = (times: number) =>
      timeByLength(LENGTH, (length) => () => {
        for (let time = 0; time < times; time++) textOf(length).split(' ').reverse();
      });
    const [once, tenTimes] = [readTimes(1), readTimes(10)];
    expect(tenTimes.growth).toBeLessThan(MOST_GROWTH);
    expect(tenTimes.ms / once.ms).toBeGreaterThan(5);
    expect(tenTimes.ms / once.ms).toBeLessThan(20);
  });

  it('goes over the limit when the time follows the square of the length', () => {
    const { growth } = timeByLength(LENGTH, (length) => {
      const text = textOf(length);
      return () => readFromEveryMark(text, 16);
    });
    expect(growth).toBeGreaterThan(MOST_GROWTH);
  });
});
