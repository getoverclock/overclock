import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

import { BAR_STYLES, type BarStyle, TAB_LIGHTS } from '../../src/themes/bar-styles';
import { contrast, mixOklab, parseHex, type Rgb, toHex } from '../../src/themes/color';
import { PALETTE_THEMES } from '../../src/themes/palette-themes';
import type { PaletteTheme } from '../../src/themes/theme-model';
import { REPO_DIR } from '../lab/paths';

const SKIN = join(REPO_DIR, 'src', 'platforms', 'codeforces', 'skin');
const read = (file: string): string => readFileSync(join(SKIN, file), 'utf8');

/** The tokens every light shares, and the tokens of each light by its id. */
const shared = new Map<string, string>();
const lights = new Map<string, Map<string, string>>();
postcss.parse(read('kit/topbar-lights.css')).walkRules((rule) => {
  const id = /data-oc-bar-light='([a-z]+)'/.exec(rule.selector)?.[1];
  const tokens = id ? (lights.get(id) ?? new Map<string, string>()) : shared;
  if (id) lights.set(id, tokens);
  rule.walkDecls((declaration) => {
    tokens.set(declaration.prop, declaration.value.replaceAll(/\s+/g, ' '));
  });
});

/** Splits at the commas that stand outside every bracket. */
function splitArguments(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < text.length; at++) {
    if (text[at] === '(') depth++;
    if (text[at] === ')') depth--;
    if (text[at] !== ',' || depth > 0) continue;
    parts.push(text.slice(start, at));
    start = at + 1;
  }
  return [...parts, text.slice(start)].map((part) => part.trim());
}

/** The name and the inside of a leading `name(...)`, or null. */
function call(text: string): { name: string; inside: string } | null {
  const name = /^([a-z-]+)\(/.exec(text)?.[1];
  if (!name) return null;
  let depth = 0;
  for (let at = name.length; at < text.length; at++) {
    if (text[at] === '(') depth++;
    if (text[at] === ')' && --depth === 0) return { name, inside: text.slice(name.length + 1, at) };
  }
  return null;
}

interface Paint {
  readonly role: '--site-lit' | '--site-text';
  readonly share: number;
}

/** The role and the share of it that a colour of the lights paints; null for `transparent` and for what is no colour. */
function paintOf(text: string, kind: PaletteTheme['kind']): Paint | null {
  const outer = call(text);
  if (!outer) return null;
  const { name, inside } = outer;
  if (name === 'light-dark') return paintOf(splitArguments(inside)[kind === 'light' ? 0 : 1] ?? '', kind);
  if (name === 'color-mix') {
    const [, color = '', rest] = splitArguments(inside);
    expect(rest).toBe('transparent');
    const base = paintOf(color, kind);
    return base && { ...base, share: (base.share * Number(/([\d.]+)%$/.exec(color)?.[1])) / 100 };
  }
  if (name !== 'var') return null;
  if (inside === '--site-lit' || inside === '--site-text') return { role: inside, share: 1 };
  throw new Error(`a light reads ${inside}, which this test does not know`);
}

/** A token of a light with every token of the lights file inside it written out. */
function valueOf(light: string, token: string): string {
  let value = lights.get(light)?.get(token) ?? '';
  for (let depth = 0; depth < 5; depth++) {
    value = value.replaceAll(
      /var\((--oc-light-[\w-]+)\)/g,
      (_, name: string) => lights.get(light)?.get(name) ?? shared.get(name) ?? `missing ${name}`,
    );
  }
  expect(value).not.toContain('missing');
  return value;
}

/**
 * The strongest paint of each layer of a light. The lines of 1 and 2 px (lamp, horizon, rim, ember) are left out: they
 * stand at the edge of the bar or under the name, never behind it. What the ember throws is a shadow of a 2 px line
 * blurred by 10 px, which keeps at most 16% of its colour.
 */
function peaks(light: string, kind: PaletteTheme['kind']): Paint[] {
  const strongest = (layer: string): Paint | null => {
    const colors = splitArguments(call(layer)?.inside ?? '').flatMap((stop) => paintOf(stop, kind) ?? []);
    return colors.toSorted((a, b) => b.share - a.share)[0] ?? null;
  };
  const fill = splitArguments(valueOf(light, '--oc-nav-marker-fill')).map(strongest);
  const line = splitArguments(valueOf(light, '--oc-nav-edge-color'))
    .map(strongest)
    .filter((paint) => paint?.role === '--site-lit');
  const thrown = paintOf(valueOf(light, '--oc-nav-edge-glow').replace(/^(?:0|\d+px)(?: (?:0|\d+px))* /, ''), kind);
  return [...fill, ...line, thrown && { ...thrown, share: thrown.share * 0.16 }].flatMap((paint) => paint ?? []);
}

const over = (color: string, alpha: number, ground: string): string => {
  const [top, under] = [parseHex(color), parseHex(ground)];
  return toHex(top.map((value, index) => value * alpha + (under[index] ?? 0) * (1 - alpha)) as unknown as Rgb);
};

/** The bar of a theme over its page, and the opaque colour and share of --site-lit, as palette-css.ts mixes them. */
function rolesOf({ kind, colors }: PaletteTheme): { bar: string; lit: readonly [string, number] } {
  return kind === 'light'
    ? { bar: over(mixOklab(colors.text, 7, colors.surface), 0.88, colors.bg), lit: [colors.surface, 1] }
    : { bar: over(colors.surface, 0.8, colors.bg), lit: [colors.text, 0.12] };
}

describe('the lights on the current tab', () => {
  it('have one block of tokens per row of TAB_LIGHTS and none without a row', () => {
    expect([...lights.keys()]).toEqual(TAB_LIGHTS.map(({ id }) => id));
  });

  it('read --site-lit and --site-bar as the themes mix them', () => {
    const roles = readFileSync(join(SKIN, '..', 'themes', 'palette-css.ts'), 'utf8');
    for (const line of [
      '--site-lit: var(--site-surface);',
      '--site-lit: color-mix(in oklab, var(--site-text) 12%, transparent);',
      '--site-bar: color-mix(in oklab, color-mix(in oklab, var(--site-text) 7%, var(--site-surface)) 88%, transparent);',
      '--site-bar: color-mix(in oklab, var(--site-surface) 80%, transparent);',
    ])
      expect(roles).toContain(line);
  });

  it.each(PALETTE_THEMES.flatMap((theme) => TAB_LIGHTS.map(({ id }) => [id, theme.id, theme] as const)))(
    '%s in %s: the name of the current tab has 4.5:1 where every layer is at its strongest',
    (light, _, theme) => {
      const { bar, lit } = rolesOf(theme);
      const layers = peaks(light, theme.kind);
      expect(layers.length).toBeGreaterThan(0);
      let ground = bar;
      for (const { role, share } of layers.toReversed()) {
        const [color, alpha] = role === '--site-lit' ? lit : [theme.colors.text, 1];
        ground = over(color, alpha * share, ground);
      }
      expect(contrast(theme.colors.text, bar)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.colors.text, ground)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('are left to the lights file by a style that takes one, and refused by a style with a mark of its own', () => {
    const drawsOwnMark = /--oc-nav-(?:marker|edge|glow)-/;
    for (const file of readdirSync(join(SKIN, 'bars')).filter((name) => !name.startsWith('_'))) {
      const style = (BAR_STYLES as readonly BarStyle[]).find(({ id }) => `${id}.css` === file);
      expect([file, drawsOwnMark.test(read(`bars/${file}`))]).toEqual([file, Boolean(style?.refuses?.light)]);
    }
  });

  it('set only tokens that the rail, a design system that beats them, sets back', () => {
    const rail = read('systems/rail.css');
    const set = [...lights.values()].flatMap((tokens) => [...tokens.keys()]).concat([...shared.keys()]);
    const left = new Set(set.filter((token) => token.startsWith('--oc-nav-') && !rail.includes(`${token}:`)));
    // The pointer light is off in the rail, so its place and its size draw nothing.
    expect([...left].filter((token) => !token.startsWith('--oc-nav-glow-'))).toEqual([]);
  });
});
