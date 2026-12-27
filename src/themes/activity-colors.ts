/**
 * The colors a person can give the activity grid of a profile. Each hue is one color for light and one for dark
 * themes as lightness, chroma and hue in OKLCH; the four levels of every color come from {@link ACTIVITY_STEPS}. The
 * theme generator writes both as CSS roles, and `activity-colors.test.ts` checks them in every theme.
 */
export const ACTIVITY_HUES = {
  teal: [
    [0.5, 0.09, 200],
    [0.76, 0.11, 200],
  ],
  blue: [
    [0.5, 0.17, 258],
    [0.72, 0.14, 256],
  ],
  violet: [
    [0.5, 0.19, 296],
    [0.73, 0.15, 298],
  ],
  pink: [
    [0.54, 0.2, 350],
    [0.75, 0.15, 350],
  ],
  red: [
    [0.52, 0.19, 26],
    [0.71, 0.16, 24],
  ],
  orange: [
    [0.56, 0.145, 50],
    [0.76, 0.14, 58],
  ],
  yellow: [
    [0.58, 0.12, 86],
    [0.85, 0.15, 94],
  ],
  grey: [
    [0.42, 0.008, 70],
    [0.8, 0.008, 80],
  ],
} as const;

/**
 * The share of the color in levels 1 to 3, in percent; the rest is the ground of an empty day, and level 4 is the
 * color itself. `fill` is for areas. `mark` is for thin lines and small shapes, whose first level must be stronger.
 */
export const ACTIVITY_STEPS = {
  light: { fill: [28, 52, 76], mark: [48, 66, 83] },
  dark: { fill: [30, 52, 75], mark: [48, 66, 83] },
} as const;

/** The share of the line color in an empty day over the page, in percent: `--site-line-soft` made opaque. */
export const ACTIVITY_EMPTY_LINE_PERCENT = 62;
