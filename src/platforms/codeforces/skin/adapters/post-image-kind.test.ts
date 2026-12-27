import { describe, expect, it } from 'vitest';

import { readPostImageKind } from './post-image-kind';

function image(width: number, height: number, pixel: (x: number, y: number) => number[]): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels.set(pixel(x, y), (y * width + x) * 4);
  return pixels;
}

const isEdge = (x: number, y: number): boolean => x === 0 || y === 0 || x === 9 || y === 9;

describe('readPostImageKind', () => {
  it('reads dark lines on a white ground as a diagram', () => {
    const pixels = image(10, 10, (x, y) => (x === 5 && !isEdge(x, y) ? [20, 20, 20, 255] : [252, 252, 250, 255]));
    expect(readPostImageKind(pixels, 10, 10)).toBe('diagram');
  });

  it('reads a color logo on a white ground as color on white, not a diagram', () => {
    const pixels = image(10, 10, (x, y) =>
      x >= 3 && x <= 6 && !isEdge(x, y) ? [220, 40, 60, 255] : [255, 255, 255, 255],
    );
    expect(readPostImageKind(pixels, 10, 10)).toBe('color-on-white');
  });

  it('keeps a diagram with a few colored marks a diagram', () => {
    const pixels = image(10, 10, (x, y) => {
      if (isEdge(x, y) || x < 4) return [255, 255, 255, 255];
      return y === 1 && x === 4 ? [220, 40, 60, 255] : [30, 30, 30, 255];
    });
    expect(readPostImageKind(pixels, 10, 10)).toBe('diagram');
  });

  it('reads a picture with a colored border as a photo', () => {
    const pixels = image(10, 10, () => [90, 130, 60, 255]);
    expect(readPostImageKind(pixels, 10, 10)).toBe('photo');
  });

  it('reads a photo in a white mat as a photo when white covers little of it', () => {
    const pixels = image(10, 10, (x, y) => (isEdge(x, y) ? [255, 255, 255, 255] : [90, 130, 60, 255]));
    expect(readPostImageKind(pixels, 10, 10)).toBe('photo');
  });

  it('leaves ink on a transparent ground undecided', () => {
    const pixels = image(10, 10, (x, y) => (isEdge(x, y) ? [0, 0, 0, 0] : [10, 10, 10, 255]));
    expect(readPostImageKind(pixels, 10, 10)).toBeUndefined();
  });
});
