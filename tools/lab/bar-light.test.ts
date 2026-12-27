import { partKeyframes } from '../../src/platforms/codeforces/ui/bar-row';
import { type AlphaRows, lightFaults, lightShape } from './bar-light';

const HEIGHT = 48;
const WIDTH = 160;
/** A light of 60 px in the middle whose two sides fade over `fade` px and lean by `lean` px per row. */
const light = (fade: number, lean: number): AlphaRows =>
  [...Array(HEIGHT).keys()].map((y) =>
    [...Array(WIDTH).keys()].map((x) => {
      const inside = Math.min(x - (60 - lean * y), 100 + lean * y - x);
      return Math.min(1, Math.max(0, inside / fade));
    }),
  );
const faults = (rows: AlphaRows): string[] => lightFaults(lightShape(rows, 24), HEIGHT);

describe('the sides of a light on the current tab', () => {
  it('pass when they are soft and lean', () => {
    expect(faults(light(25, 0.47))).toEqual([]);
  });

  it('fail when they are soft and stand straight, as those of the lit column did', () => {
    expect(faults(light(25, 0))).toEqual(['a side of the light is straight for 48 of 48 px (at most 17)']);
  });

  it('fail when they lean and are hard', () => {
    expect(faults(light(8, 0.47))).toEqual([
      'beside the label the light changes by 0.125 from one pixel to the next (at most 0.05)',
    ]);
  });

  it('fail when no light is painted, as on a page without the bar', () => {
    expect(faults(light(25, 0).map((row) => row.map(() => 0)))).toEqual(['no light is painted (at most 0.00)']);
  });
});

describe('partKeyframes', () => {
  /** The width a part is seen with at each step: its own width, its scale and the scale of the mark around it. */
  const seen = (from: number, to: number, partFrom: number, partTo: number): number[] =>
    partKeyframes(from, to, partFrom, partTo, 'X').map(({ transform }, step, all) => {
      const mark = (from + ((to - from) * step) / (all.length - 1)) / to;
      return Math.round(partTo * mark * Number(/[\d.]+/.exec(transform)?.[0]) * 10) / 10;
    });

  it('keeps a part of a fixed size as it is while the mark is stretched', () => {
    expect(new Set(seen(95, 48, 16, 16))).toEqual(new Set([16]));
  });

  it('lets a light reach past its tab by the same length on the whole way', () => {
    expect(seen(48, 96, 48 + 52, 96 + 52)).toEqual([100, 106, 112, 118, 124, 130, 136, 142, 148]);
  });
});
