/**
 * The browsers the stylesheets are compiled for: the first versions that run every modern feature Overclock's CSS
 * uses natively, light-dark() (Chrome 123) and relative colours such as `oklch(from var(--x) l c h)` (Chrome 122).
 * An older target makes the CSS compiler rewrite light-dark() into variables that only a declared color-scheme
 * sets, which Classic, being native, never declares. A target without `:has()` (Firefox before 121) makes it wrap a
 * selector list that holds one into `:is(...)`, and Chrome then tests that rule on every element of the page.
 */
export const CSS_TARGET = ['chrome123', 'edge123', 'firefox121', 'safari17.5'];

/** The same floor for the manifest's minimum_chrome_version. */
export const MINIMUM_CHROME_VERSION = '123';
