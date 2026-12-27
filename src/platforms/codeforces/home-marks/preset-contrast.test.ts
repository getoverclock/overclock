import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { contrast, fromLinear, fromOklch, mixOklab, oklchToLinear, type Rgb, toHex, toOklch } from '@/themes/color';
import { colorsOfMark, HOME_MARKS } from '@/themes/home-marks';
import { PALETTE_THEMES } from '@/themes/palette-themes';
import { accentTextColor, type PaletteTheme } from '@/themes/theme-model';

import { barSurfaces, inkForPreset, LEFT_OUT, presetStops } from './preset-contrast';

const CODEFORCES = join(import.meta.dirname, '..');
const read = (...path: string[]): string => readFileSync(join(CODEFORCES, ...path), 'utf8');

/** The colours a preset puts on the letters and the symbol of a mark in a theme, as the browser mixes them. */
function colorsIn(theme: PaletteTheme, preset: string): string[] {
  const text = theme.colors.text;
  const accent = accentTextColor(theme);
  if (preset === 'accent') return [accent];
  if (preset === 'signal') return [accent, text];
  if (preset === 'rank' || preset === 'warm') {
    const share = inkForPreset(theme, preset);
    return presetStops(theme)[preset].map((stop) => mixOklab(text, share, stop));
  }
  return [text];
}

/** `--site-brand`, the tone of "Forces" in the logo, as palette-css.ts sets it for each kind of theme. */
const BRAND_HUE = (265 * Math.PI) / 180;
const BRAND = { light: fromOklch([0.48, 0.11, BRAND_HUE]), dark: fromOklch([0.74, 0.11, BRAND_HUE]) } as const;

describe('the colours of the home mark on the bar', () => {
  it('knows every background that a top bar style gives the bar', () => {
    const files = readdirSync(join(CODEFORCES, 'skin', 'bars')).map((file) => read('skin', 'bars', file));
    const used = files.flatMap((css) =>
      [...css.matchAll(/--oc-bar-background:\s*([^;]+);/g)].map(([, value]) => value),
    );
    const known = Object.keys(barSurfaces(PALETTE_THEMES[0]!)).map((role) => `var(${role})`);
    expect([...new Set(used)].toSorted()).toEqual(known.toSorted());
  });

  const presets = [...new Set(HOME_MARKS.flatMap((mark) => colorsOfMark(mark)))];

  it.each(PALETTE_THEMES.map((theme) => [theme.id, theme] as const))(
    'have 4.5:1 in %s with every preset, on every bar',
    (_, theme) => {
      for (const [role, surface] of Object.entries(barSurfaces(theme)))
        for (const preset of presets)
          for (const color of colorsIn(theme, preset))
            expect(contrast(color, surface), `${preset} ${color} on ${role}`).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(PALETTE_THEMES.map((theme) => [theme.id, theme] as const))(
    'have 4.5:1 in %s for "Forces" and the sponsor line of the logo',
    (_, theme) => {
      for (const [role, surface] of Object.entries(barSurfaces(theme)))
        for (const color of [BRAND[theme.kind], theme.colors.text2])
          expect(contrast(color, surface), `${color} on ${role}`).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('writes the share of text ink into the block of each theme, 100% where the preset is left out', () => {
    const css = read('themes', 'palette-themes.generated.css');
    const leftOut: string[] = [];
    for (const theme of PALETTE_THEMES) {
      const block = css.split(`html[data-oc-theme='${theme.id}'] {`, 2)[1]?.split('}', 1)[0] ?? '';
      for (const preset of ['rank', 'warm'] as const) {
        const share = inkForPreset(theme, preset);
        expect(block, theme.id).toContain(`--oc-mark-deepen-${preset}: ${String(share)}%;`);
        if (share === LEFT_OUT) leftOut.push(`${theme.id} ${preset}`);
      }
    }
    expect(leftOut).toMatchInlineSnapshot(`[]`);
  });
});

/** The value of a CSS length-free expression with calc(), min(), max() and clamp(). */
function evaluate(expression: string): number {
  const tokens = expression.match(/[a-z]+(?=\()|\d*\.?\d+|[-+*/(),]/g) ?? [];
  let at = 0;
  const factor = (): number => {
    const token = tokens[at++] ?? '';
    if (token === '-') return -factor();
    if (!/[a-z(]/.test(token)) return Number(token);
    if (token !== '(') at++;
    const values = [sum()];
    while (tokens[at] === ',') {
      at++;
      values.push(sum());
    }
    at++;
    const [low = 0, value = 0, high = 0] = values;
    if (token === 'clamp') return Math.max(low, Math.min(value, high));
    return token === 'min' ? Math.min(...values) : token === 'max' ? Math.max(...values) : low;
  };
  const product = (): number => {
    let value = factor();
    while (tokens[at] === '*' || tokens[at] === '/') value = tokens[at++] === '*' ? value * factor() : value / factor();
    return value;
  };
  function sum(): number {
    let value = product();
    while (tokens[at] === '+' || tokens[at] === '-')
      value = tokens[at++] === '+' ? value + product() : value - product();
    return value;
  }
  return sum();
}

/** The colour of `oklch(from <base> <channels>)`, with the properties of the drawing read in. */
function relativeColor(base: string, channels: string, properties: ReadonlyMap<string, string>, isLight: boolean) {
  let text = channels;
  while (text.includes('var('))
    text = text.replace(/var\((--[\w-]+)(?:,0)?\)/, (_, name: string) =>
      name === '--oc-mark-day' ? String(Number(isLight)) : (properties.get(name) ?? 'missing'),
    );
  const [l, c, h] = toOklch(base);
  const read = { l, c, h: ((h * 180) / Math.PI + 360) % 360 };
  const filled = text.replaceAll(/(?<![a-z])[lch](?![a-z])/g, (name) => read[name as 'l'].toFixed(6));
  const parts: string[] = [''];
  let depth = 0;
  for (const char of filled) {
    depth += char === '(' ? 1 : char === ')' ? -1 : 0;
    if (char === ' ' && depth === 0) parts.push('');
    else parts.push(`${parts.pop() ?? ''}${char}`);
  }
  const [lightness = 0, chroma = 0, hue = 0] = parts.map(evaluate);
  // Chrome cuts off what a screen cannot show, it does not look for the nearest colour.
  const channels01 = oklchToLinear([lightness, chroma, (hue * Math.PI) / 180]).map((v) => Math.min(1, Math.max(0, v)));
  return toHex(channels01.map(fromLinear) as unknown as Rgb);
}

describe('the tones of the marks of a material', () => {
  const drawing = (id: string): string => (JSON.parse(read('home-marks', 'drawings', `${id}.json`)) as { m: string }).m;
  const propertiesOf = (html: string): Map<string, string> =>
    new Map(
      (/ style="([^"]*)"/.exec(html)?.[1] ?? '')
        .split(';')
        .filter((line) => line.startsWith('--'))
        .map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1)] as const),
    );
  const basesOf = (theme: PaletteTheme): string[] => [
    theme.colors.text2,
    ...['accent', 'rank', 'warm'].flatMap((preset) => colorsIn(theme, preset)),
  ];

  it('evaluates as the browser does', () => {
    expect(evaluate('clamp(-1,(100 + 105*clamp(0,(265 - 152)*99,1) - 265)/30,1)')).toBe(-1);
    expect(evaluate('calc(min(.5 + .2,.6)*(1 - 0) + 2)')).toBeCloseTo(2.6);
    expect(relativeColor('#4080ff', 'l c h', new Map(), false)).toBe('#4080ff');
  });

  it.each(PALETTE_THEMES.map((theme) => [theme.id, theme] as const))('have 4.5:1 in %s on every bar', (_, theme) => {
    const isLight = theme.kind === 'light';
    const bars = Object.values(barSurfaces(theme));
    const expectReadable = (what: string, letter: string, grounds: readonly string[]): void => {
      for (const ground of grounds)
        expect(contrast(letter, ground), `${what} ${letter} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    };
    const fold = propertiesOf(drawing('fold'));
    const neon = propertiesOf(drawing('neon'));
    const board = / fill="oklch\(from var\(--site-text\) ([^"]+)\)"/.exec(drawing('neon'))?.[1] ?? '';
    const enamel = /stop-color:oklch\(from var\(--c\) ([^"]+)\)"/.exec(drawing('plaque'))?.[1] ?? '';
    const letters = [...new Set(drawing('plaque').match(/#(?:fff|dfe6f1)(?=")/g))].map((hex) =>
      hex.length === 4 ? '#ffffff' : hex,
    );
    expect(letters).toHaveLength(2);
    for (const base of basesOf(theme)) {
      for (const tone of ['--1', '--2', '--3', '--4', '--5'])
        expectReadable(`fold ${tone}`, relativeColor(base, `var(${tone})`, fold, isLight), bars);
      const ground = isLight ? [relativeColor(theme.colors.text, board, neon, isLight)] : bars;
      for (const tone of ['--t', '--l'])
        expectReadable(`neon ${tone}`, relativeColor(base, `var(${tone})`, neon, isLight), ground);
      for (const letter of letters) expectReadable('plaque', letter, [relativeColor(base, enamel, new Map(), isLight)]);
    }
  });
});
