import { describe, expect, it } from 'vitest';

import { type FontPaint, fontPaintFaults } from './first-paint-fonts';

const early: FontPaint = {
  firstFrame: 110,
  requests: [{ file: 'geist-var.woff2', start: 40, end: 60 }],
  firstScreen: ['geist-var.woff2'],
  shifts: [],
};
const shift = { at: 190, value: 0.04, sources: 'p, p' };

describe('first paint fonts check', () => {
  it('passes when the first screen font is ready before the first frame, whatever moves later', () => {
    expect(fontPaintFaults({ ...early, shifts: [shift] })).toEqual([]);
  });

  it('reports a first screen font that finishes after the first frame, and the shift after it', () => {
    const late = { ...early, requests: [{ file: 'geist-var.woff2', start: 105, end: 140 }], shifts: [shift] };
    expect(fontPaintFaults(late)).toEqual([
      'geist-var.woff2 finished at 140 ms, after the first frame with text at 110 ms',
      'layout shift of 0.0400 at 190 ms, after geist-var.woff2: p, p',
    ]);
  });

  it('reports a first screen font that never finishes, and a file requested twice', () => {
    const request = { file: 'geist-var.woff2', start: 40, end: 60 };
    expect(fontPaintFaults({ ...early, requests: [{ ...request, end: null }] })).toEqual([
      'geist-var.woff2 did not finish',
    ]);
    expect(fontPaintFaults({ ...early, requests: [request, { ...request, start: 100, end: 108 }] })).toEqual([
      'geist-var.woff2 is requested more than once',
    ]);
  });

  it('leaves out a late font that draws only below the first screen, and the shifts after it', () => {
    const code = { file: 'jetbrains-mono-var.woff2', start: 150, end: 180 };
    expect(fontPaintFaults({ ...early, requests: [...early.requests, code], shifts: [shift] })).toEqual([]);
  });
});
