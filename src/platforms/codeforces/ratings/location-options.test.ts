import { describe, expect, it } from 'vitest';

import { locationOptionReader, parseLocationOption, readLocationOptions } from './location-options';

describe('parseLocationOption', () => {
  it('takes the count from the last comma, so names with commas keep them', () => {
    expect(parseLocationOption('1', 'NIT Agartala , 283, 2')).toEqual({
      value: '1',
      name: 'NIT Agartala, 283',
      count: 2,
    });
    expect(parseLocationOption('2', 'Bonaire, Saint Eustatius and Saba , 4')).toEqual({
      value: '2',
      name: 'Bonaire, Saint Eustatius and Saba',
      count: 4,
    });
  });

  it('collapses the whitespace Codeforces leaves in option text', () => {
    expect(parseLocationOption('3', '\n   NIT  -  Trichy,\n 3 ')).toEqual({
      value: '3',
      name: 'NIT - Trichy',
      count: 3,
    });
  });

  it('skips the "any" option, an empty name and a text without a count', () => {
    expect(parseLocationOption('', 'any country')).toBeNull();
    expect(parseLocationOption('5609', ', 115265')).toBeNull();
    expect(parseLocationOption('7', 'No count here')).toBeNull();
  });
});

describe('locationOptionReader', () => {
  it('reads 500 options per slice, stops when time runs out and resumes where it stopped', () => {
    // Plain objects: happy-dom takes quadratic time to build a real select this long.
    const select = {
      options: [
        { value: '', text: 'any organization' },
        ...Array.from({ length: 1200 }, (_, i) => ({ value: String(i + 1), text: `School ${i + 1}, ${i + 1}` })),
      ],
    };
    const reader = locationOptionReader(select);
    let slices = 1;
    expect(reader.read(() => slices-- > 0)).toBe(false);
    expect(reader.options).toHaveLength(499);
    slices = 1;
    expect(reader.read(() => slices-- > 0)).toBe(false);
    expect(reader.options).toHaveLength(999);
    expect(reader.read(() => true)).toBe(true);
    expect(reader.options).toEqual(readLocationOptions(select));
  });
});
