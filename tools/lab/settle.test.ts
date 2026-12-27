import { describe, expect, it } from 'vitest';

import { type NetworkState, type PageState, unsettledReasons } from './settle';

const still: PageState = {
  awake: 10_000,
  changedAt: 1000,
  lastChange: 'added section#.oc.oc-debrief',
  complete: true,
  fontsLoading: 0,
  mathPending: false,
  images: [],
};
const silent: NetworkState = { pending: [], apiAt: null };

describe('unsettledReasons', () => {
  it('calls a still page with a silent network settled', () => {
    expect(unsettledReasons(still, silent)).toEqual([]);
  });

  it('waits after an API call for longer than the 2.1 s until the next one, although nothing changes', () => {
    expect(unsettledReasons({ ...still, awake: 4200 }, { pending: [], apiAt: 1900 })).toHaveLength(1);
    expect(unsettledReasons({ ...still, awake: 4900 }, { pending: [], apiAt: 1900 })).toEqual([]);
  });

  it('names what changed last while the page still changes', () => {
    expect(unsettledReasons({ ...still, changedAt: 9500 }, silent)).toEqual([
      'the page still changes: added section#.oc.oc-debrief',
    ]);
  });

  it('names every request, image, font and formula it waits for', () => {
    const reasons = unsettledReasons(
      { ...still, complete: false, fontsLoading: 2, mathPending: true, images: ['/a.png'] },
      { pending: ['/late.js'], apiAt: null },
    );
    expect(reasons).toEqual([
      'the document is still loading',
      'requests without an answer: /late.js',
      'images still loading: /a.png',
      '2 fonts still loading',
      'MathJax is still typesetting',
    ]);
  });
});
