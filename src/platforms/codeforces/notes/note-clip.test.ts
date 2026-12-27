import { describe, expect, it } from 'vitest';

import { glanceHeight, type RenderedLine } from './note-clip';

/** Lines one under the other, each with its number of rows. */
function stack(
  parts: readonly (readonly [kind: 'text' | 'code' | 'blank' | 'fence', rows?: number])[],
): RenderedLine[] {
  let at = 0;
  return parts.map(([kind, rows = 1]) => {
    const row = kind === 'code' ? 20 : kind === 'fence' ? 0 : 22;
    const paddingTop = kind === 'fence' ? 8 : 0;
    const top = at;
    at += kind === 'blank' ? 12 : paddingTop + rows * row;
    return {
      top,
      bottom: at,
      row,
      paddingTop,
      code: kind === 'code' || kind === 'fence',
      blank: kind === 'blank' || kind === 'fence',
    };
  });
}

describe('glanceHeight', () => {
  it('ends after the last whole row of a wrapped line', () => {
    expect(glanceHeight(stack([['text'], ['text', 9]]), 100)).toBe(88);
  });

  it('grows to the end of the code line the limit falls into', () => {
    // Text to 88, a fence to 96, then code lines that end at 116 and 136.
    expect(glanceHeight(stack([['text', 4], ['fence'], ['code'], ['code']]), 110)).toBe(116);
  });

  it('ends before a gap or a code block when no line of it shows', () => {
    expect(glanceHeight(stack([['text', 4], ['blank'], ['text']]), 95)).toBe(88);
    expect(glanceHeight(stack([['text', 4], ['fence'], ['code']]), 92)).toBe(88);
  });

  it('keeps the limit when no line is known', () => {
    expect(glanceHeight([], 198)).toBe(198);
  });
});
