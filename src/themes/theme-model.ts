import { contrast, mix, mixOklab, shadeForContrast } from './color';

/** The base colors every palette theme defines, in theme file order. All other theme colors are derived from these. */
export const BASE_COLOR_NAMES = [
  'bg',
  'surface',
  'text',
  'text2',
  'text3',
  'line',
  'accent',
  'onAccent',
  'link',
  'ok',
  'bad',
  'warn',
  'comment',
  'keyword',
  'string',
  'number',
  'function',
  'type',
] as const;

export type BaseColors = Readonly<Record<(typeof BASE_COLOR_NAMES)[number], string>>;

/** Derived colors a theme may set itself when its source palette defines them. */
export const OVERRIDE_NAMES = ['surface2', 'lineStrong', 'accentSoft'] as const;

export type DerivedOverrides = Partial<Readonly<Record<(typeof OVERRIDE_NAMES)[number], string>>>;

/** A theme defined as data: its palette plus where the palette comes from. */
export interface PaletteTheme {
  /** Lowercase kebab-case, also the `data-oc-theme` value on `<html>`. */
  readonly id: string;
  readonly name: string;
  readonly kind: 'light' | 'dark';
  readonly author: string;
  /** The official palette or theme repository the colors come from. */
  readonly source: string;
  readonly license: string;
  readonly colors: BaseColors;
  readonly overrides?: DerivedOverrides;
}

/**
 * How derived colors are mixed from the base colors, as `[mixed-in color, percent, base color]`: the numbers of the
 * design mock. The theme generator writes them as CSS `color-mix(in oklab, ...)` once for every theme, and uses
 * the same numbers to check contrast. `hover` and `pressed` are translucent layers of the text color in CSS; the
 * value here is the layer over the surface.
 */
export const DERIVED_MIXES = {
  surface2: ['text', 4, 'surface'],
  hover: ['text', 6, 'surface'],
  pressed: ['text', 11, 'surface'],
  lineStrong: ['text', 14, 'line'],
  accentSoft: ['accent', 12, 'surface'],
  accentText: ['accent', 82, 'text'],
  okSoft: ['ok', 12, 'surface'],
  badSoft: ['bad', 12, 'surface'],
  warnSoft: ['warn', 13, 'surface'],
} as const satisfies Record<string, readonly [keyof BaseColors, number, keyof BaseColors]>;

type DerivedName = keyof typeof DERIVED_MIXES;

/** A translucent layer over a surface is composited in sRGB; every other derived color is mixed in OKLab. */
const LAYERS: ReadonlySet<DerivedName> = new Set(['hover', 'pressed']);

/** The value of one derived color for a theme: its override, or the mix. */
export function derivedColor(theme: PaletteTheme, name: DerivedName): string {
  const override = (theme.overrides as Readonly<Record<string, string | undefined>> | undefined)?.[name];
  if (override) return override;
  const [over, percent, base] = DERIVED_MIXES[name];
  return (LAYERS.has(name) ? mix : mixOklab)(theme.colors[over], percent, theme.colors[base]);
}

/** Every background text can sit on in a theme: page, card, inset areas and the soft status tints. */
export function textBackgrounds(theme: PaletteTheme): string[] {
  return [
    theme.colors.bg,
    theme.colors.surface,
    derivedColor(theme, 'surface2'),
    derivedColor(theme, 'hover'),
    derivedColor(theme, 'okSoft'),
    derivedColor(theme, 'badSoft'),
    derivedColor(theme, 'warnSoft'),
  ];
}

const MIN_TEXT_CONTRAST = 4.5;

/** The share of the page color in `--site-well` on dark themes, as color-roles.generated.css mixes it. */
const DARK_WELL_PAGE_PERCENT = 55;

/**
 * Every background code is drawn on: the card under a submission source and the submit page's editor (surface), the
 * inset surface under pretty printed code, and the well under other editors (`--site-well`, the page mixed into the
 * surface on dark themes).
 */
export function codeBackgrounds(theme: PaletteTheme): string[] {
  const { bg, surface } = theme.colors;
  const well = theme.kind === 'dark' ? mixOklab(bg, DARK_WELL_PAGE_PERCENT, surface) : surface;
  return [surface, derivedColor(theme, 'surface2'), well];
}

/**
 * The accent as a text color (`--site-accent-text`): the mock's mix of accent and text, moved to the nearest shade
 * that reaches 4.5:1 on the page, the surface and the inset surface. Many source palettes use a pale accent that is
 * a fill, not a text color.
 */
export function accentTextColor(theme: PaletteTheme): string {
  const backgrounds = [theme.colors.bg, theme.colors.surface, derivedColor(theme, 'surface2')];
  const shade = shadeForContrast(derivedColor(theme, 'accentText'), backgrounds, MIN_TEXT_CONTRAST);
  if (!shade) throw new Error(`Theme "${theme.id}": no shade of the accent reaches ${MIN_TEXT_CONTRAST}:1 as text`);
  return shade;
}
/** Colors used as text that the generator moves to a readable shade of the same hue. */
const READABLE_ROLES = ['link', 'ok', 'bad', 'warn'] as const;
const SYNTAX_ROLES = ['comment', 'keyword', 'string', 'number', 'function', 'type'] as const;

type ReadableRole = (typeof READABLE_ROLES)[number] | (typeof SYNTAX_ROLES)[number];

/**
 * The text-like colors of a theme in the shade that reaches 4.5:1 on every background they appear on (syntax
 * colors, comments included, on every code background). Throws when the theme's own text levels or on-accent text
 * miss 4.5:1, because those are never adjusted.
 */
export function readableColors(theme: PaletteTheme): Record<ReadableRole, string> {
  const { colors } = theme;
  const page = [colors.bg, colors.surface, derivedColor(theme, 'surface2')];
  const failures = (['text', 'text2', 'text3'] as const)
    .flatMap((role) =>
      page
        .map((bg) => [role, bg, contrast(colors[role], bg)] as const)
        .filter(([, , ratio]) => ratio < MIN_TEXT_CONTRAST),
    )
    .map(([role, bg, ratio]) => `${role} ${colors[role]} on ${bg} is ${ratio.toFixed(2)}:1`);
  const onAccent = contrast(colors.onAccent, colors.accent);
  if (onAccent < MIN_TEXT_CONTRAST)
    failures.push(`onAccent ${colors.onAccent} on accent ${colors.accent} is ${onAccent.toFixed(2)}:1`);
  if (failures.length)
    throw new Error(`Theme "${theme.id}" misses ${MIN_TEXT_CONTRAST}:1 text contrast: ${failures.join('; ')}`);

  const shade = (role: ReadableRole, backgrounds: readonly string[], minimum: number): string => {
    const result = shadeForContrast(colors[role], backgrounds, minimum);
    if (!result) throw new Error(`Theme "${theme.id}": no shade of ${role} ${colors[role]} reaches ${minimum}:1`);
    return result;
  };
  const code = codeBackgrounds(theme);
  return {
    ...(Object.fromEntries(
      READABLE_ROLES.map((role) => [role, shade(role, textBackgrounds(theme), MIN_TEXT_CONTRAST)]),
    ) as Record<(typeof READABLE_ROLES)[number], string>),
    ...(Object.fromEntries(SYNTAX_ROLES.map((role) => [role, shade(role, code, MIN_TEXT_CONTRAST)])) as Record<
      (typeof SYNTAX_ROLES)[number],
      string
    >),
  };
}
