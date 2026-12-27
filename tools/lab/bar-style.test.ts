import { contrast, distance } from './bar-style';

describe('contrast', () => {
  it('is 21 for black on white and 1 for a colour on itself, in either order', () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21);
    expect(contrast([255, 255, 255], [0, 0, 0])).toBeCloseTo(21);
    expect(contrast([238, 238, 238], [238, 238, 238])).toBe(1);
  });

  it('gives the 1.16:1 that a white mark had on the light bar', () => {
    expect(contrast([255, 255, 255], [238, 238, 238])).toBeCloseTo(1.16, 2);
  });
});

describe('distance', () => {
  it('is the largest difference of one channel', () => {
    expect(distance([255, 255, 255], [250, 250, 248])).toBe(7);
    expect(distance([10, 20, 30], [10, 20, 30])).toBe(0);
  });
});
