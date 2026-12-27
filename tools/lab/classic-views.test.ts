import { describe, expect, it } from 'vitest';

import { maskBoxes, OWN_VIEWS, pageStateFaults } from './classic-views';
import { LAB_PAGES } from './pages';

describe('own views in the Classic gate', () => {
  it('stand on pages that a run over every page opens', () => {
    const pages = LAB_PAGES.map(({ id }) => id);
    expect(OWN_VIEWS.filter(({ page }) => !pages.includes(page))).toEqual([]);
  });
});

describe('pageStateFaults', () => {
  const native = {
    overflow: 'visible visible, body visible visible',
    inert: 0,
    scroll: '0,0',
    scrollbar: 'auto auto auto',
  };

  it('passes a page that scrolls and answers as without Overclock', () => {
    expect(pageStateFaults(native, { ...native })).toEqual([]);
  });

  it('names a scroll lock and inert parts that a closed view left behind', () => {
    const left = { ...native, overflow: 'hidden hidden, body visible visible', inert: 3 };
    expect(pageStateFaults(native, left)).toEqual([
      'overflow is hidden hidden, body visible visible instead of visible visible, body visible visible',
      'inert is 3 instead of 0',
    ]);
  });
});

describe('maskBoxes', () => {
  const image = () => ({ data: Buffer.alloc(4 * 3 * 4, 255), width: 4, height: 3 });

  it('blanks the box of the view on both captures and counts what stays compared', () => {
    const [a, b] = [image(), image()];
    expect(maskBoxes([a, b], [{ x: 0, y: 1, width: 4, height: 2 }])).toBe(4);
    for (const { data } of [a, b]) {
      expect(data.subarray(0, 16).every((value) => value === 255)).toBe(true);
      expect(data.subarray(16).every((value) => value === 0)).toBe(true);
    }
  });

  it('compares nothing under a view that covers the window, and all of it without a box', () => {
    expect(maskBoxes([image(), image()], [{ x: -5, y: -5, width: 50, height: 50 }])).toBe(0);
    expect(maskBoxes([image(), image()], [{ x: 9, y: 0, width: 5, height: 3 }])).toBe(12);
    expect(maskBoxes([image(), image()], [])).toBe(12);
  });
});
