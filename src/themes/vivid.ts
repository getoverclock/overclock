/**
 * Wide-gamut color for themes. Colors keep their OKLCH hue and lightness and take more chroma where the display
 * gamut allows: an sRGB value for every screen, and a Display P3 value for `@media (color-gamut: p3)`.
 */
import { fromLinear, luminance, type Oklch, oklchToLinear, toHex, toOklch } from './color';

/** A color for both gamuts: `srgb` as `#rrggbb`, `p3` as `color(display-p3 r g b)`. */
export interface VividColor {
  readonly srgb: string;
  readonly p3: string;
}

export type Gamut = 'srgb' | 'p3';

/** Linear sRGB to linear Display P3 (both D65). */
function linearSrgbToP3([r, g, b]: readonly number[]): [number, number, number] {
  return [
    0.822_462_1 * (r ?? 0) + 0.177_538 * (g ?? 0),
    0.033_194_1 * (r ?? 0) + 0.966_805_8 * (g ?? 0),
    0.017_082_7 * (r ?? 0) + 0.072_397_4 * (g ?? 0) + 0.910_519_9 * (b ?? 0),
  ];
}

function channels(lch: Oklch, gamut: Gamut): number[] {
  const linear = oklchToLinear(lch);
  return gamut === 'srgb' ? [...linear] : linearSrgbToP3(linear);
}

/** True when the gamut can show the color; `tolerance` is how far a linear channel may sit outside 0 to 1. */
export function inGamut(lch: Oklch, gamut: Gamut, tolerance = 1e-6): boolean {
  return channels(lch, gamut).every((v) => v >= -tolerance && v <= 1 + tolerance);
}

/** The highest chroma at this lightness and hue that the gamut can show. */
function maxChroma(lightness: number, hue: number, gamut: Gamut): number {
  let [low, high] = [0, 0.4];
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (inGamut([lightness, mid, hue], gamut)) low = mid;
    else high = mid;
  }
  return low;
}

/** WCAG contrast of an OKLCH color (any gamut) against an sRGB background. */
function contrastOf(lch: Oklch, background: string): number {
  const [r, g, b] = oklchToLinear(lch);
  const y = Math.max(0, 0.2126 * r + 0.7152 * g + 0.0722 * b);
  const other = luminance(background);
  return (Math.max(y, other) + 0.05) / (Math.min(y, other) + 0.05);
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function srgbHex(lch: Oklch): string {
  return toHex(
    channels(lch, 'srgb').map((v) => fromLinear(clamp01(v))) as unknown as readonly [number, number, number],
  );
}

function p3String(lch: Oklch): string {
  const [r, g, b] = channels(lch, 'p3').map((v) => (fromLinear(clamp01(v)) / 255).toFixed(4));
  return `color(display-p3 ${r ?? 0} ${g ?? 0} ${b ?? 0})`;
}

/** One color for both gamuts from its OKLCH value on sRGB screens and its OKLCH value on Display P3 screens. */
export function toVividColor(srgb: Oklch, p3: Oklch): VividColor {
  return { srgb: srgbHex(srgb), p3: p3String(p3) };
}

/** Display P3 chroma limits that keep saturated text from glaring: dark backgrounds take less. */
const CHROMA_CAP = { dark: 0.2, light: 0.28 } as const;

/**
 * The Display P3 version of an sRGB color: same hue and lightness, chroma raised by a third (capped against glare)
 * and clipped to P3, then lowered again until `passes` accepts it. Returns the sRGB color as P3 when no boost passes.
 */
export function widenGamut(hex: string, dark: boolean, passes: (p3: Oklch) => boolean): string {
  const [lightness, chroma, hue] = toOklch(hex);
  const target = Math.min(
    maxChroma(lightness, hue, 'p3'),
    Math.max(chroma, Math.min(chroma * 1.35, CHROMA_CAP[dark ? 'dark' : 'light'])),
  );
  for (let i = 0; i <= 10; i++) {
    const candidate: Oklch = [lightness, target - ((target - chroma) * i) / 10, hue];
    if (passes(candidate)) return p3String(candidate);
  }
  return p3String([lightness, chroma, hue]);
}

/** WCAG contrast of an OKLCH color against an sRGB color, for `widenGamut` checks. */
export function oklchContrast(lch: Oklch, background: string): number {
  return contrastOf(lch, background);
}
