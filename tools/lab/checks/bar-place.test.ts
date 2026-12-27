import { describe, expect, it } from 'vitest';

import { type BarPlace, barPlaceFaults, filterFaults, stripFaults } from './bar-place';

const short: BarPlace = { page: 'not-found', scrolls: false, left: 76.5, leftWithPalette: 76.5, leftWithView: 76.5 };
const long: BarPlace = { page: 'problemset', scrolls: true, left: 76.5, leftWithPalette: 76.5, leftWithView: 76.5 };

describe('top bar place check', () => {
  it('passes when the bar keeps one place', () => {
    expect(barPlaceFaults([short, long])).toEqual([]);
  });

  it('reports a bar that moves by half a scrollbar between a short and a long page', () => {
    expect(barPlaceFaults([{ ...short, left: 84, leftWithPalette: 84, leftWithView: 84 }, long])).toEqual([
      'the bar starts at 84 px on not-found and at 76.5 px on problemset',
    ]);
  });

  it('reports a bar that moves when a layer opens', () => {
    expect(barPlaceFaults([short, { ...long, leftWithPalette: 84 }])).toEqual([
      'the command palette moves the bar on problemset from 76.5 px to 84 px',
    ]);
    expect(barPlaceFaults([{ ...short, leftWithView: 69 }, long])).toEqual([
      'My practice moves the bar on not-found from 76.5 px to 69 px',
    ]);
  });

  it('does not pass on pages of one kind', () => {
    expect(barPlaceFaults([long, long])).toEqual(['the check needs a page that scrolls and one that does not']);
  });
});

describe('filters of My practice on a first visit', () => {
  it('pass when they show once and stay', () => {
    expect(
      filterFaults([
        { at: 0, place: null },
        { at: 90, place: '77,154' },
      ]),
    ).toEqual([]);
  });

  it('are reported when they go away, come back or move, and when they never show', () => {
    const looks = [
      { at: 90, place: '77,154' },
      { at: 210.4, place: null },
      { at: 540, place: '77,154' },
      { at: 900, place: '77,160' },
    ];
    expect(filterFaults(looks)).toEqual([
      'the filters of My practice went away at 210 ms',
      'the filters of My practice came back at 540 ms',
      'the filters of My practice moved from 77,154 to 77,160 at 900 ms',
    ]);
    expect(filterFaults([{ at: 0, place: null }])).toEqual(['the filters of My practice never showed']);
  });
});

describe('room of the scrollbar under a layer', () => {
  it('passes when it is as dim as the page, give or take rounding', () => {
    expect(stripFaults([{ layer: 'the command palette', page: [187, 186, 184], strip: [187, 186, 183] }])).toEqual([]);
  });

  it('is reported when it stays bright', () => {
    expect(stripFaults([{ layer: 'a Codeforces popup', page: [187, 186, 184], strip: [250, 250, 248] }])).toEqual([
      'beside a Codeforces popup the page is 187 186 184 and the strip 250 250 248',
    ]);
  });
});
