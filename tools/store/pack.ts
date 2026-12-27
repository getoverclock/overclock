/** What the Chrome Web Store takes, and the pictures of the store page (docs/store/README.md). */
import { join } from 'node:path';

import { REPO_DIR } from '../lab/paths';

export const STORE_DIR = join(REPO_DIR, 'docs', 'store');

const STORE_WIDTH = 1280;
const STORE_HEIGHT = 800;

/** The most characters the store takes for the short description. */
export const MAX_SUMMARY = 132;

/** The icon the store shows, and the size of its artwork inside the transparent padding. */
export const ICON_FILE = join(REPO_DIR, 'public', 'icon', '128.png');
export const ICON_SIZE = 128;
export const ICON_ARTWORK = 96;

/** The large logo, and the folder with one drawing for each small size. */
export const LOGO_FILE = join(REPO_DIR, 'docs', 'assets', 'logo.svg');
export const LOGO_DIR = join(REPO_DIR, 'src', 'assets', 'logo');
/** The other icons: the name of the drawing and of the icon, and the size in pixels. */
export const TOOLBAR_ICONS = [
  ['16', 16],
  ['24', 24],
  ['32', 32],
  ['48', 48],
  ['paused-16', 16],
  ['paused-32', 32],
] as const;

interface Picture {
  /** Where the picture is, under docs/store. */
  readonly file: string;
  readonly width: number;
  readonly height: number;
}

/** A part of the product in a picture: a file of shoot.mts, where it stands, and how large the part is drawn. */
export interface Panel {
  readonly shot: string;
  readonly x: number;
  readonly y: number;
  /** The size of the part that the picture shows, from its top left corner, in pixels of the page. */
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  /** The panel runs out of the picture at the bottom, so its lower corners are square. */
  readonly isCutBelow?: boolean;
  /** The one part with the bright edge. */
  readonly isLit?: boolean;
  readonly label?: string;
}

export type PackPicture =
  | (Picture & {
      readonly kind: 'screenshot';
      readonly headline: readonly [string, string];
      /** Which theme it shows, because a new user starts in Classic. */
      readonly note: string;
      /** The brightness of the scene behind it, from 0 to 1. It rises from the first picture to the last. */
      readonly light: number;
      readonly panels: readonly Panel[];
    })
  | (Picture & { readonly kind: 'tile' })
  | (Picture & { readonly kind: 'marquee'; readonly panels: readonly Panel[] });

const screenshot = (
  file: string,
  headline: readonly [string, string],
  note: string,
  light: number,
  ...panels: Panel[]
): PackPicture => ({
  kind: 'screenshot',
  file: `screenshots/${file}.png`,
  headline,
  note,
  light,
  panels,
  width: STORE_WIDTH,
  height: STORE_HEIGHT,
});

const DARK = 'With the Overclock Dark theme';
const inTheme = (theme: string, label: string, x: number): Panel => ({
  shot: `code-${theme}`,
  label,
  x,
  y: 364,
  width: 368,
  height: 440,
  scale: 1,
  isCutBelow: true,
});

/** Every picture of the submission; the screenshots in the order a visitor sees them. */
export const PACK: readonly PackPicture[] = [
  screenshot(
    '1-submit',
    ['Submit right under', 'the problem.'],
    DARK,
    0.12,
    { shot: 'submit', x: 64, y: 322, width: 557, height: 330, scale: 1.62, isCutBelow: true },
    { shot: 'verdict', x: 676, y: 640, width: 218, height: 39, scale: 2.5, isLit: true },
  ),
  screenshot('2-find', ['Find anything', 'from one field.'], DARK, 0.3, {
    shot: 'palette',
    x: 64,
    y: 322,
    width: 718,
    height: 414,
    scale: 1.604,
    isCutBelow: true,
  }),
  screenshot('3-contests', ['Your next contest,', 'up front.'], DARK, 0.5, {
    shot: 'contests',
    x: 64,
    y: 340,
    width: 697,
    height: 384,
    scale: 1.653,
    isCutBelow: true,
  }),
  screenshot('4-new-rank', ['Your new rank,', 'full screen.'], DARK, 0.75, {
    shot: 'moment',
    x: 186,
    y: 322,
    // Without the empty strip that the page keeps for its scroll bar.
    width: 1136,
    height: 672,
    scale: 0.8,
    isCutBelow: true,
  }),
  screenshot(
    '5-looks',
    ['33 themes.', 'Or keep Classic.'],
    'Classic is the default',
    1,
    inTheme('synthwave-84', 'Synthwave ’84', 64),
    inTheme('solarized-light', 'Solarized Light', 456),
    inTheme('night-owl', 'Night Owl', 848),
  ),
  { kind: 'tile', file: 'promo/tile-440x280.png', width: 440, height: 280 },
  {
    kind: 'marquee',
    file: 'promo/marquee-1400x560.png',
    width: 1400,
    height: 560,
    panels: [
      { shot: 'submit', x: 784, y: 52, width: 557, height: 358, scale: 1.02 },
      { shot: 'verdict', x: 700, y: 412, width: 218, height: 39, scale: 2, isLit: true },
    ],
  },
];
