import { describe, expect, it } from 'vitest';

import { cropOf, focusOf, whiteGroundOf } from './photo';

const REST = { zoom: 1, x: 0, y: 0 };

/** A photo of one colour with a block of skin colour in it. */
function photo(width: number, height: number, face: { x: number; y: number; side: number }, alpha = 255) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const isFace = x >= face.x && x < face.x + face.side && y >= face.y && y < face.y + face.side;
      data.set(isFace ? [210, 160, 120, 255] : [40, 60, 90, alpha], (y * width + x) * 4);
    }
  return { data, width, height };
}

describe('focusOf', () => {
  it('finds a face at the side', () => {
    const { x, y, isCutout } = focusOf(photo(48, 32, { x: 32, y: 6, side: 10 }));
    expect(x).toBeGreaterThan(0.65);
    expect(y).toBeLessThan(0.5);
    expect(isCutout).toBe(false);
  });

  it('looks at the upper middle of an empty photo and knows a cut out one', () => {
    expect(focusOf(photo(20, 20, { x: 0, y: 0, side: 0 }))).toEqual({ x: 0.5, y: 0.42, isCutout: false });
    expect(focusOf(photo(20, 20, { x: 6, y: 6, side: 8 }, 0)).isCutout).toBe(true);
  });
});

describe('cropOf', () => {
  it.each([
    [300, 100],
    [100, 300],
    [80, 80],
  ])('fills the box from a photo of %i x %i and stays in it', (width, height) => {
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1]) {
        const part = cropOf({ width, height }, { x: 0.9, y: 0.1 }, { width: 400, height: 500 }, { zoom: 1.4, x, y });
        expect(part.width / part.height).toBeCloseTo(0.8);
        expect(Math.min(part.x, part.y)).toBeGreaterThanOrEqual(0);
        expect(part.x + part.width).toBeLessThanOrEqual(width + 0.001);
        expect(part.y + part.height).toBeLessThanOrEqual(height + 0.001);
      }
  });

  it('shows less of the photo with zoom', () => {
    const at = (zoom: number) =>
      cropOf({ width: 300, height: 300 }, { x: 0.5, y: 0.5 }, { width: 10, height: 10 }, { ...REST, zoom }).width;
    expect(at(2)).toBe(at(1) / 2);
  });
});

describe('whiteGroundOf', () => {
  const side = 20;
  /** White, with a dark ring around a white shirt in the middle. */
  const photo = (ground: number): Pick<ImageData, 'data' | 'width' | 'height'> => {
    const data = new Uint8ClampedArray(side * side * 4).fill(255);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const away = Math.max(Math.abs(x - 9.5), Math.abs(y - 9.5));
        const light = away > 6 ? ground : away > 4 ? 40 : 255;
        data.fill(light, (y * side + x) * 4, (y * side + x) * 4 + 3);
      }
    return { data, width: side, height: side };
  };

  it('finds the white behind a person and leaves white clothes alone', () => {
    const ground = whiteGroundOf(photo(255));
    expect(ground?.[0]).toBeGreaterThan(0);
    expect(ground?.[9 * side + 9]).toBe(0);
  });

  it('leaves every other photo as it is', () => {
    expect(whiteGroundOf(photo(180))).toBeNull();
  });
});
