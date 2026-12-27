import { themeRankColors } from '@/platforms/codeforces/ranks';

import { ACTIVITY_EMPTY_LINE_PERCENT, ACTIVITY_HUES, ACTIVITY_STEPS } from './activity-colors';
import { contrast, fromOklch, mix, mixOklab } from './color';
import { PALETTE_THEMES } from './palette-themes';
import { accentTextColor, type PaletteTheme, readableColors } from './theme-model';

/** The lowest contrast between an empty day and level 1, and between two levels, in every colour and theme. */
const FILL_FLOOR = 1.2;
/** Lines and small shapes start at a strong level 1, so their upper levels are closer to each other. */
const LINE_FLOOR = 1.15;
const LINE_FIRST_FLOOR = 1.45;
/** The strongest level against the page: 3:1 is the WCAG floor for a graphic. */
const STRONGEST_FLOOR = 3;

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const emptyDay = ({ colors }: PaletteTheme): string => mix(colors.line, ACTIVITY_EMPTY_LINE_PERCENT, colors.bg);

/** Every colour a person can see in the theme; "Rank" is the rank of the person on the page. */
function coloursIn(theme: PaletteTheme): Record<string, string> {
  const at = theme.kind === 'light' ? 0 : 1;
  return {
    green: readableColors(theme).ok,
    theme: accentTextColor(theme),
    ...Object.fromEntries(Object.entries(themeRankColors(theme)).map(([rank, { srgb }]) => [`rank ${rank}`, srgb])),
    ...Object.fromEntries(
      Object.entries(ACTIVITY_HUES).map(([name, values]) => {
        const [lightness, chroma, hue] = values[at];
        return [name, fromOklch([lightness, chroma, radians(hue)])];
      }),
    ),
  };
}

const stepsOf = (theme: PaletteTheme, colour: string, shares: readonly number[]): number[] => {
  const levels = [emptyDay(theme), ...shares.map((share) => mixOklab(colour, share, emptyDay(theme))), colour];
  return levels.slice(1).map((level, index) => contrast(level, levels[index] ?? ''));
};

const cases = PALETTE_THEMES.map((theme) => [theme.id, theme] as const);

describe('the colours of the activity', () => {
  it.each(cases)('%s: each level of an area stands apart from the one below it', (_, theme) => {
    for (const [name, colour] of Object.entries(coloursIn(theme))) {
      if (name === 'green') continue; // Its areas keep the shades the heatmap always had.
      const steps = stepsOf(theme, colour, ACTIVITY_STEPS[theme.kind].fill);
      expect([name, steps, Math.min(...steps) >= FILL_FLOOR]).toEqual([name, steps, true]);
    }
  });

  it.each(cases)('%s: a line of level 1 is clear on the page, and each next level is stronger', (_, theme) => {
    for (const [name, colour] of Object.entries(coloursIn(theme))) {
      const [first = 0, ...others] = stepsOf(theme, colour, ACTIVITY_STEPS[theme.kind].mark);
      expect([name, first, first >= LINE_FIRST_FLOOR]).toEqual([name, first, true]);
      expect([name, others, Math.min(...others) >= LINE_FLOOR]).toEqual([name, others, true]);
    }
  });

  it.each(cases)('%s: the number on a block of the segment tree reaches 4.5:1 on every level', (_, theme) => {
    for (const [name, colour] of Object.entries(coloursIn(theme))) {
      const isGreen = name === 'green';
      const ground = isGreen ? theme.colors.surface : emptyDay(theme);
      const shares = isGreen ? [28, 50, 74] : ACTIVITY_STEPS[theme.kind].fill;
      for (const block of [...shares.map((share) => mixOklab(colour, share, ground)), colour]) {
        // The rule of `.oc-activity-block-number` in kit/activity.css, with the luminance read from the contrast.
        const luminance = (contrast(block, '#000000') - 1) * 0.05;
        const number = luminance < 0.179 ? '#ffffff' : '#000000';
        expect([name, block, contrast(number, block) >= 4.5]).toEqual([name, block, true]);
      }
    }
  });

  it.each(cases)('%s: the strongest level reaches 3:1 on the page', (_, theme) => {
    for (const [name, colour] of Object.entries(coloursIn(theme)))
      expect([name, contrast(colour, theme.colors.bg) >= STRONGEST_FLOOR]).toEqual([name, true]);
  });
});
