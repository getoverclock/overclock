import { describe, expect, it } from 'vitest';

import { positionAt, readSourceLines, shortSource, sourceAt } from './script-profile';

describe('source map positions', () => {
  const map = JSON.stringify({
    version: 3,
    sources: ['../src/a.ts', '../src/platforms/b.ts'],
    mappings: 'AAAA;AACA,IAAI;ACEA',
  });
  const { sources, lines } = readSourceLines(map);

  it('gives the source file and one-based source line of a generated position', () => {
    expect(positionAt(lines, sources, 0, 0)).toEqual({ source: '../src/a.ts', line: 1 });
    expect(positionAt(lines, sources, 1, 5)).toEqual({ source: '../src/a.ts', line: 2 });
    expect(positionAt(lines, sources, 2, 3)).toEqual({ source: '../src/platforms/b.ts', line: 4 });
    expect(sourceAt(lines, sources, 2, 3)).toBe('../src/platforms/b.ts');
  });

  it('gives null where the map has no segment', () => {
    expect(positionAt(lines, sources, 5, 0)).toBeNull();
  });

  it('cuts a source path to the part under src', () => {
    expect(shortSource('../src/platforms/b.ts')).toBe('platforms/b.ts');
  });
});
