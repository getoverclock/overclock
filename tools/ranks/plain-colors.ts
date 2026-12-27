/** A colour in OKLab: lightness, then the two hue axes. */
type Lab = readonly [l: number, a: number, b: number];

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function labOfHex(hex: string): Lab {
  const digits =
    hex.length === 4
      ? (hex.slice(1).match(/./g) ?? []).map((digit) => digit + digit)
      : (hex.slice(1).match(/../g) ?? []);
  const [r = 0, g = 0, b = 0] = digits.map((pair) => toLinear(Number.parseInt(pair, 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function hexOfLab([light, a, b]: Lab): string {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channels = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => Math.round(fromLinear(Math.min(1, Math.max(0, v))) * 255));
  const hex = `#${channels.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  return hex.replace(/^#(.)\1(.)\2(.)\3$/, '#$1$2$3');
}

/** The index after the bracket that closes the one opened at `open`. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    if (text[i] === ')' && --depth === 0) return i + 1;
  }
  throw new Error(`No closing bracket in ${text}`);
}

/** Splits at `separator`, but not inside brackets. */
function split(text: string, separator: ',' | ' '): string[] {
  const parts = [''];
  let depth = 0;
  for (const letter of text) {
    if (letter === '(') depth++;
    if (letter === ')') depth--;
    if (letter === separator && depth === 0) parts.push('');
    else parts.push(`${parts.pop() ?? ''}${letter}`);
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** One channel of a relative colour: the channel itself, or it with something added or multiplied. */
function channel(text: string, own: number): number {
  const sum = /^calc\([lch] ([+*-]) (-?[\d.]+)\)$/.exec(text);
  if (sum) {
    const value = Number(sum[2]);
    return sum[1] === '*' ? own * value : sum[1] === '+' ? own + value : own - value;
  }
  if (/^[lch]$/.test(text)) return own;
  const value = Number(text);
  if (Number.isNaN(value)) throw new Error(`Not a channel: ${text}`);
  return value;
}

function labOf(color: string, tones: ReadonlyMap<string, string>): Lab {
  if (color.startsWith('#')) return labOfHex(color);
  const body = color.slice(color.indexOf('(') + 1, -1);
  if (color.startsWith('var(')) {
    const [name = '', fallback] = split(body, ',');
    const value = tones.get(name) ?? fallback;
    if (!value) throw new Error(`No value for ${name}`);
    return labOf(value, tones);
  }
  if (color.startsWith('color-mix(in oklab,')) {
    const [, first = '', second = ''] = split(body, ',');
    const [base = '', share = ''] = split(first, ' ');
    const part = Number.parseFloat(share) / 100;
    const [from, to] = [labOf(base, tones), labOf(second, tones)];
    const mix = (i: 0 | 1 | 2): number => from[i] * part + to[i] * (1 - part);
    return [mix(0), mix(1), mix(2)];
  }
  if (color.startsWith('oklch(from ')) {
    const [, base = '', l = '', c = '', h = ''] = split(body, ' ');
    const [light, a, b] = labOf(base, tones);
    const chroma = Math.max(0, channel(c, Math.hypot(a, b)));
    const hue = (channel(h, (Math.atan2(b, a) * 180) / Math.PI) * Math.PI) / 180;
    return [Math.min(1, Math.max(0, channel(l, light))), chroma * Math.cos(hue), chroma * Math.sin(hue)];
  }
  throw new Error(`Not a colour of the drawings: ${color}`);
}

/**
 * `svg` with every computed colour as a hex value. The drawing programs write `var()`, `color-mix(in oklab, ...)` and
 * `oklch(from ...)`; the finished files hold no names, so they are smaller and a page has nothing to compute.
 */
export function withPlainColors(svg: string, tones: ReadonlyMap<string, string>): string {
  const known = new Map<string, string>();
  const start = /(?:var|color-mix|oklch)\(/g;
  let out = '';
  let from = 0;
  for (let match = start.exec(svg); match; match = start.exec(svg)) {
    const end = closing(svg, start.lastIndex - 1);
    const color = svg.slice(match.index, end);
    const hex = known.get(color) ?? hexOfLab(labOf(color, tones));
    known.set(color, hex);
    out += svg.slice(from, match.index) + hex;
    from = start.lastIndex = end;
  }
  return out + svg.slice(from);
}
