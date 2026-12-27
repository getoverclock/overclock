import { readInkTreatment } from './statement-image-backdrop';

type Pixel = readonly [red: number, green: number, blue: number, alpha: number];
const CLEAR: Pixel = [0, 0, 0, 0];
const BLACK: Pixel = [10, 10, 10, 255];
const GREY: Pixel = [120, 122, 125, 255];
const BLUE: Pixel = [20, 40, 160, 255];
const WHITE: Pixel = [255, 255, 255, 255];

const pixels = (...runs: readonly (readonly [Pixel, number])[]): Uint8ClampedArray =>
  Uint8ClampedArray.from(runs.flatMap(([pixel, count]) => Array.from({ length: count }, () => pixel).flat()));

describe('readInkTreatment', () => {
  it.each([
    ['inverts black and grey ink on a clear ground', pixels([CLEAR, 80], [BLACK, 15], [GREY, 5]), 'invert'],
    ['keeps ink with color on a tile', pixels([CLEAR, 80], [BLACK, 15], [BLUE, 5]), 'tile'],
    ['leaves a picture on its own ground alone', pixels([WHITE, 80], [BLACK, 20]), 'none'],
    ['leaves light ink on a clear ground alone', pixels([CLEAR, 80], [WHITE, 20]), 'none'],
    ['leaves an empty picture alone', pixels([CLEAR, 100]), 'none'],
  ])('%s', (_name, sample, treatment) => {
    expect(readInkTreatment(sample)).toBe(treatment);
  });
});
