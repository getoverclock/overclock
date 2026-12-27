import { browser } from 'wxt/browser';

import tabFont from './tab-font.woff2?inline';

/** One font file with the descriptors of its `@font-face` rule in `src/styles/tokens.css`. */
interface FontFile {
  readonly family: string;
  readonly path: '/fonts/geist-var.woff2' | '/fonts/inter-var.woff2' | '/fonts/jetbrains-mono-var.woff2';
  readonly weight: string;
}

/**
 * The text font of each design system: the first family of its `--oc-font-sans` (`skin/systems/<id>.css`). Classic has
 * the one of `tokens.css`, for the pages where Overclock's own parts are in the first paint.
 */
const TEXT_FONTS: Readonly<Record<string, FontFile>> = {
  classic: { family: 'Overclock Inter', path: '/fonts/inter-var.woff2', weight: '100 900' },
  overclock: { family: 'Overclock Geist', path: '/fonts/geist-var.woff2', weight: '100 900' },
  rail: { family: 'Overclock Inter', path: '/fonts/inter-var.woff2', weight: '100 900' },
};

/** The code font of every design system: the first family of `--oc-font-mono`. */
const CODE_FONT: FontFile = { family: 'Overclock Mono', path: '/fonts/jetbrains-mono-var.woff2', weight: '100 800' };

/**
 * Pages that draw code or a contest countdown on every visit, as the side column of the home page does. A post may hold
 * code too, but only its text tells, so there the `@font-face` rule requests the font when a layout needs it.
 */
const CODE_PATH =
  /^\/$|\/(?:problem|submission)\/|\/\d+\/problems\/?$|\/(?:submit|customtest)(?:\/|$)|^\/contests\/?$|^\/apiHelp(?:\/|$)/;

/** The font files that a page at `pathname` draws its first screen with in design system `system`. */
export function firstScreenFonts(system: string, pathname: string): FontFile[] {
  const text = TEXT_FONTS[system];
  return [...(text ? [text] : []), ...(CODE_PATH.test(pathname) ? [CODE_FONT] : [])];
}

/** The rule of the text font of `system`, for a document of its own such as the frame of an editor. */
export function textFontRule(system: string): string {
  const font = TEXT_FONTS[system];
  if (!font) return '';
  return `@font-face { font-family: '${font.family}'; src: url('${browser.runtime.getURL(font.path)}') format('woff2'); font-weight: ${font.weight}; font-display: swap; }`;
}

const requested = new Set<string>();

/** Geist with only the letters and weights of the tabs, made by `tools/skin/tab-font.py`. Named in `kit/nav.css`. */
const TAB_FONT_FAMILY = 'Overclock Tabs';

/**
 * The tabs are in the first frame, and in a few loads the file of the text font comes after it. The fallback font has
 * other widths, so the row would then move. A font made from bytes is ready at once.
 */
function addTabFont(): void {
  if (requested.has(TAB_FONT_FAMILY)) return;
  requested.add(TAB_FONT_FAMILY);
  const bytes = Uint8Array.from(atob(tabFont.slice(tabFont.indexOf(',') + 1)), (char) => char.charCodeAt(0));
  document.fonts.add(new FontFace(TAB_FONT_FAMILY, bytes, { weight: '500 600' }));
}

/**
 * Requests the first screen's fonts before the page has text. Chrome requests a font only when a layout finds text
 * that uses it, so without this the first paint shows the fallback font and lines rewrap a moment later.
 *
 * Two shorter ways do not work: `document.fonts.load()` finds no `@font-face` rule at `document_start`, where the
 * injected stylesheets are not in place yet, and Chrome does not give a preloaded extension file to such a rule.
 */
export function loadFirstScreenFonts(system: string): void {
  if (system === 'overclock') addTabFont();
  for (const { family, path, weight } of firstScreenFonts(system, location.pathname)) {
    if (requested.has(family)) continue;
    requested.add(family);
    const face = new FontFace(family, `url("${browser.runtime.getURL(path)}") format("woff2")`, {
      weight,
      display: 'swap',
    });
    document.fonts.add(face);
    // Without the file the rule of the stylesheet and the fallback fonts still draw the text.
    face.load().catch(() => document.fonts.delete(face));
  }
}
