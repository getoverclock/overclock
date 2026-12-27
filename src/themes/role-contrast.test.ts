import { contrast, mixOklab } from './color';
import { PALETTE_THEMES } from './palette-themes';
import { accentTextColor, codeBackgrounds, derivedColor, type PaletteTheme, readableColors } from './theme-model';

/**
 * Contrast floors of the role contract, for every built-in theme. 4.5:1 is WCAG 2.2 AA for text under 24 px, and
 * every role below is used as text at 11 to 17 px. The two transient accent states (hover, pressed) lighten or
 * darken the fill toward the label color by the mock's formula, so their floor is 3:1, the AA floor for large
 * text and for the parts of a control.
 */
const TEXT_FLOOR = 4.5;
const TRANSIENT_FLOOR = 3;

/** The fixed neutrals of `--site-on-status`, as sRGB hex of the values in color-roles.generated.css. */
const ON_STATUS = { light: '#fcfcfc', dark: '#100e0b' } as const;

const cases = PALETTE_THEMES.map((theme) => [theme.id, theme] as const);

describe('role contrast floors', () => {
  it.each(cases)('%s: text roles reach 4.5:1 on the page, the surface and the inset surface', (_, theme) => {
    const readable = readableColors(theme);
    const roles: Readonly<Record<string, string>> = {
      text: theme.colors.text,
      'text-2': theme.colors.text2,
      'text-3': theme.colors.text3,
      link: readable.link,
      ok: readable.ok,
      bad: readable.bad,
      warn: readable.warn,
      'accent-text': accentTextColor(theme),
    };
    const backgrounds = [theme.colors.bg, theme.colors.surface, derivedColor(theme, 'surface2')];
    for (const [role, color] of Object.entries(roles))
      for (const background of backgrounds)
        expect([role, background, contrast(color, background) >= TEXT_FLOOR]).toEqual([role, background, true]);
  });

  it.each(cases)('%s: every syntax role reaches 4.5:1 on every code background', (_, theme) => {
    const readable = readableColors(theme);
    for (const role of ['comment', 'keyword', 'string', 'number', 'function', 'type'] as const)
      for (const background of codeBackgrounds(theme))
        expect([role, background, contrast(readable[role], background) >= TEXT_FLOOR]).toEqual([
          role,
          background,
          true,
        ]);
  });

  it.each(cases)('%s: label on the accent, on a status fill and on a status tint', (_, theme: PaletteTheme) => {
    const { accent, onAccent } = theme.colors;
    const readable = readableColors(theme);
    expect(contrast(onAccent, accent)).toBeGreaterThanOrEqual(TEXT_FLOOR);
    expect(contrast(onAccent, mixOklab(accent, 90, onAccent))).toBeGreaterThanOrEqual(TRANSIENT_FLOOR);
    expect(contrast(onAccent, mixOklab(accent, 80, onAccent))).toBeGreaterThanOrEqual(TRANSIENT_FLOOR);
    for (const status of ['ok', 'bad', 'warn'] as const) {
      expect(contrast(ON_STATUS[theme.kind], readable[status])).toBeGreaterThanOrEqual(TEXT_FLOOR);
      expect(contrast(readable[status], derivedColor(theme, `${status}Soft`))).toBeGreaterThanOrEqual(TEXT_FLOOR);
    }
  });
});
