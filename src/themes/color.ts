/** Color math for themes: WCAG contrast, sRGB mixing as CSS `color-mix(in srgb, ...)` does it, and OKLCH. */

/** Three channels: 0 to 255 when encoded, 0 to 1 when linear. */
export type Rgb = readonly [r: number, g: number, b: number];

/** Parses `#rgb` or `#rrggbb` into 0 to 255 channels. */
export function parseHex(hex: string): Rgb {
  const body = hex.replace('#', '');
  const full = body.length === 3 ? body.replace(/./g, '$&$&') : body;
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error(`Not a hex color: ${hex}`);
  return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16)) as unknown as Rgb;
}

/** Formats 0 to 255 channels as lowercase `#rrggbb`. */
export function toHex([r, g, b]: Rgb): string {
  const channel = (v: number): string =>
    Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** The inverse of the sRGB transfer curve, also used by Display P3: encoded 0 to 255 to linear 0 to 1. */
export function toLinear(v: number): number {
  const c = v / 255;
  return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** The sRGB transfer curve, also used by Display P3: linear 0 to 1 to encoded 0 to 255. */
export function fromLinear(c: number): number {
  return 255 * (c <= 0.003_130_8 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
}

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map(toLinear) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colors, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The same result as CSS `color-mix(in srgb, <a> <percent>%, <b>)`. */
export function mix(a: string, percent: number, b: string): string {
  const [ca, cb] = [parseHex(a), parseHex(b)];
  const t = percent / 100;
  return toHex([0, 1, 2].map((i) => (ca[i] ?? 0) * t + (cb[i] ?? 0) * (1 - t)) as unknown as Rgb);
}

/** OKLCH lightness 0 to 1, chroma, and hue in radians. */
export type Oklch = readonly [l: number, c: number, h: number];

/** The OKLCH coordinates of an sRGB hex color. */
export function toOklch(hex: string): Oklch {
  const [r, g, b] = parseHex(hex).map(toLinear) as unknown as Rgb;
  const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b);
  const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b);
  const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b);
  const L = 0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s;
  const A = 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s;
  const B = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

/** Linear sRGB channels of an OKLCH color; values outside 0 to 1 mean it is out of gamut. */
export function oklchToLinear([lightness, chroma, h]: Oklch): Rgb {
  const L = lightness;
  const A = chroma * Math.cos(h);
  const B = chroma * Math.sin(h);
  const l = (L + 0.396_337_777_4 * A + 0.215_803_757_3 * B) ** 3;
  const m = (L - 0.105_561_345_8 * A - 0.063_854_172_8 * B) ** 3;
  const s = (L - 0.089_484_177_5 * A - 1.291_485_548 * B) ** 3;
  return [
    4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s,
    -1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s,
    -0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s,
  ];
}

/** The same result as CSS `color-mix(in oklab, <a> <percent>%, <b>)` for two opaque colors. */
export function mixOklab(a: string, percent: number, b: string): string {
  const [la, ca, ha] = toOklch(a);
  const [lb, cb, hb] = toOklch(b);
  const t = percent / 100;
  const lightness = la * t + lb * (1 - t);
  const A = ca * Math.cos(ha) * t + cb * Math.cos(hb) * (1 - t);
  const B = ca * Math.sin(ha) * t + cb * Math.sin(hb) * (1 - t);
  return toHex(oklchToLinear([lightness, Math.hypot(A, B), Math.atan2(B, A)]).map(fromLinear) as unknown as Rgb);
}

/** The OKLCH color in sRGB, lowering chroma until it fits the gamut, so hue and lightness stay. */
export function fromOklch([lightness, startChroma, h]: Oklch): string {
  let chroma = startChroma;
  for (;;) {
    const rgb = oklchToLinear([lightness, chroma, h]);
    if (rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4) || chroma <= 0) return toHex(rgb.map(fromLinear) as never);
    chroma = Math.max(0, chroma - 0.002);
  }
}

/**
 * Returns `color`, or the nearest shade of its hue (by OKLCH lightness) that reaches `minimum` contrast on every
 * one of `backgrounds`. Shades move away from the backgrounds' lightness: lighter on dark themes, darker on light
 * ones. Returns null when no shade of the hue can reach it.
 */
export function shadeForContrast(color: string, backgrounds: readonly string[], minimum: number): string | null {
  const passes = (candidate: string): boolean => backgrounds.every((bg) => contrast(candidate, bg) >= minimum);
  if (passes(color)) return color;
  const lighten = backgrounds.every((bg) => luminance(bg) < 0.18);
  const [L, C, h] = toOklch(color);
  for (let step = 1; step <= 200; step++) {
    const next = lighten ? L + step * 0.005 : L - step * 0.005;
    if (next < 0 || next > 1) break;
    const candidate = fromOklch([next, C, h]);
    if (passes(candidate)) return candidate;
  }
  return null;
}
