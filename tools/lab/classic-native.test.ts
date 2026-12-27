import { createContext, runInContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { classicMatchesNative, frozenDateScript } from './classic-native';

describe('classicMatchesNative', () => {
  it('passes a page with no changed pixel, the same frames and the same document height', () => {
    expect(classicMatchesNative(0, true, { native: 5200, classic: 5200 }, 0)).toBe(true);
  });

  it('fails a page whose document height differs although the capped captures are equal', () => {
    expect(classicMatchesNative(0, true, { native: 5200, classic: 5230 }, 0)).toBe(false);
  });

  it('fails a page with changed pixels or other frames', () => {
    expect(classicMatchesNative(12, true, { native: 900, classic: 900 }, 0)).toBe(false);
    expect(classicMatchesNative(0, false, { native: 900, classic: 900 }, 0)).toBe(false);
  });

  it('fails a page where an Overclock element changes a Codeforces element although the captures are equal', () => {
    expect(classicMatchesNative(0, true, { native: 900, classic: 900 }, 1)).toBe(false);
  });

  it('fails an equal page that a closed view left locked', () => {
    expect(classicMatchesNative(0, true, { native: 900, classic: 900 }, 0, 1)).toBe(false);
  });
});

describe('frozenDateScript', () => {
  // A context of its own has only what a page has, so a helper that tsx or a bundler adds would throw here too.
  const page = createContext({});
  runInContext(frozenDateScript(1000), page);

  it('stops the current time and leaves given times alone', () => {
    const read = 'JSON.stringify([Date.now(), new Date().getTime(), new Date(5000).getTime(), Date.UTC(1970, 0, 1)])';
    expect(runInContext(read, page)).toBe('[1000,1000,5000,0]');
  });

  it('keeps dates real dates', () => {
    expect(runInContext('new Date() instanceof Date && typeof Date() === "string"', page)).toBe(true);
  });
});
