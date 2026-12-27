import { toOklch } from './color';
import { contrastRatio, fromHsl, parseColor, readableColor, relativeLuminance, toHsl } from './contrast-guard';

const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };
const GITHUB_DARK = { r: 13, g: 17, b: 23 };

describe('contrast guard colors', () => {
  it('parses computed rgb and rgba colors', () => {
    expect(parseColor('rgb(1, 2, 3)')).toEqual({ r: 1, g: 2, b: 3, a: 1 });
    expect(parseColor('rgba(10, 20, 30, 0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseColor('color(srgb 1 0.5 0 / 0.25)')).toEqual({ r: 255, g: 127.5, b: 0, a: 0.25 });
    expect(parseColor('transparent')).toBeNull();
    expect(parseColor(null)).toBeNull();
  });

  it('parses the oklab and oklch colors Chrome reports for color-mix in oklab', () => {
    const [l, c, h] = toOklch('#d01d21');
    const oklab = parseColor(`oklab(${l} ${c * Math.cos(h)} ${c * Math.sin(h)} / 0.5)`);
    expect([oklab?.r, oklab?.g, oklab?.b].map((v) => Math.round(v ?? -1))).toEqual([208, 29, 33]);
    expect(oklab?.a).toBe(0.5);
    const oklch = parseColor(`oklch(${l} ${c} ${(h * 180) / Math.PI})`);
    expect([oklch?.r, oklch?.g, oklch?.b].map((v) => Math.round(v ?? -1))).toEqual([208, 29, 33]);
    const lightChip = parseColor('oklab(0.945942 0.022476 0.0114652)');
    expect(relativeLuminance(lightChip ?? BLACK)).toBeGreaterThan(0.8);
  });

  it('clips a Display P3 color to sRGB and refuses a form it does not know', () => {
    const white = parseColor('color(display-p3 1 1 1)');
    expect([white?.r, white?.g, white?.b].map((v) => Math.round(v ?? -1))).toEqual([255, 255, 255]);
    const red = parseColor('color(display-p3 1 0 0)');
    expect([red?.r, red?.g, red?.b].map((v) => Math.round(v ?? -1))).toEqual([255, 0, 0]);
    expect(parseColor('lab(50 20 30)')).toBeNull();
    expect(parseColor('color(rec2020 1 0 0)')).toBeNull();
  });

  it('computes WCAG luminance and contrast', () => {
    expect(relativeLuminance(WHITE)).toBeCloseTo(1, 10);
    expect(relativeLuminance(BLACK)).toBe(0);
    expect(contrastRatio(WHITE, BLACK)).toBeCloseTo(21, 10);
    expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 10);
    expect(contrastRatio({ r: 118, g: 118, b: 118 }, WHITE)).toBeCloseTo(4.54, 2);
  });

  it('round-trips colors through HSL', () => {
    for (const color of [
      { r: 255, g: 0, b: 0 },
      { r: 0, g: 0, b: 255 },
      { r: 170, g: 0, b: 170 },
      { r: 3, g: 168, b: 158 },
      { r: 128, g: 128, b: 128 },
    ]) {
      const [h, s, l] = toHsl(color);
      expect(fromHsl(h, s, l)).toEqual(color);
    }
    expect(toHsl({ r: 255, g: 0, b: 0 })).toEqual([0, 1, 0.5]);
  });

  it('lightens dark text on a dark background until it is readable', () => {
    const blue = { r: 0, g: 0, b: 255 };
    expect(contrastRatio(blue, GITHUB_DARK)).toBeLessThan(4.5);
    const fixed = readableColor(blue, GITHUB_DARK);
    expect(contrastRatio(fixed, GITHUB_DARK)).toBeGreaterThanOrEqual(4.5);
    expect(relativeLuminance(fixed)).toBeGreaterThan(relativeLuminance(blue));
    const [hue] = toHsl(fixed);
    expect(hue).toBeCloseTo(toHsl(blue)[0], 2);
  });

  it('darkens light text on a light background', () => {
    const yellow = { r: 255, g: 255, b: 0 };
    const fixed = readableColor(yellow, WHITE);
    expect(contrastRatio(fixed, WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(relativeLuminance(fixed)).toBeLessThan(relativeLuminance(yellow));
  });

  it('turns the other way when lightening cannot reach the contrast, as for white text on a mid blue button', () => {
    const button = { r: 81, g: 125, b: 200 };
    const fixed = readableColor(WHITE, button);
    expect(contrastRatio(WHITE, button)).toBeLessThan(4.5);
    expect(contrastRatio(fixed, button)).toBeGreaterThanOrEqual(4.5);
    expect(relativeLuminance(fixed)).toBeLessThan(relativeLuminance(button));
  });

  it('never returns a color less readable than the original', () => {
    const background = { r: 120, g: 120, b: 120 };
    const original = { r: 255, g: 255, b: 255 };
    expect(contrastRatio(readableColor(original, background), background)).toBeGreaterThanOrEqual(
      contrastRatio(original, background),
    );
  });
});
