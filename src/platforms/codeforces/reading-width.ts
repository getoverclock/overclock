import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { isSplitDrawn } from '@/platforms/codeforces/problem-layout';
import { areSingleKeysOn, followKeyHints } from '@/platforms/codeforces/shortcut-keys';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { showNoticePill } from '@/platforms/codeforces/ui/notice-pill';
import { getSettings, onSettingsChanged, saveSettings, type Settings } from '@/settings/settings';

type ReadingWidth = Settings['readingWidth'];

/** The site's own `localStorage` keeps the last reading width, so a narrow page is narrow from the first paint. */
const CACHE_KEY = 'oc-reading';

/** The key that switches the reading width on any page a palette theme draws (listed in the palette's shortcuts). */
export const READING_WIDTH_KEY = 'w';

const READING_WIDTH_TOGGLE = 'oc-reading-toggle';

let current: ReadingWidth = 'comfortable';
let widthBeforePreview: ReadingWidth | null = null;

function paintToggle(button: HTMLElement): void {
  const narrow = current === 'narrow';
  const press = `Press ${READING_WIDTH_KEY.toUpperCase()} for ${narrow ? 'comfortable' : 'narrow'}.`;
  button.title = `Reading width: ${current}${areSingleKeysOn() ? `. ${press}` : ''}`;
  const size = button.classList.contains('oc-button--xs') ? 14 : 16;
  button.replaceChildren(
    narrow
      ? lineIcon(['M4 4v16', 'M20 4v16', 'M7 12h3', 'M14 12h3', 'm9 10 2 2-2 2', 'm15 10-2 2 2 2'], size)
      : lineIcon(['M4 4v16', 'M20 4v16', 'M7 12h10', 'm9 10-2 2 2 2', 'm15 10 2 2-2 2'], size),
  );
}

function paintToggles(): void {
  for (const button of document.querySelectorAll<HTMLElement>(`.${READING_WIDTH_TOGGLE}`)) paintToggle(button);
}

/** Sets `data-oc-reading="narrow"` on `<html>` for the narrow width only, and redraws every reading width control. */
function apply(width: ReadingWidth): void {
  current = width;
  const root = document.documentElement;
  if (width === 'narrow') root.dataset.ocReading = 'narrow';
  else delete root.dataset.ocReading;
  paintToggles();
}

/**
 * Development builds only: `#oc-reading=narrow` pins the reading width for the tab, so the lab can load a page in
 * narrow from its first paint.
 */
function readDevPin(): ReadingWidth | null {
  if (!import.meta.env.DEV) return null;
  try {
    const pinned = new URLSearchParams(location.hash.slice(1)).get('oc-reading');
    if (pinned) sessionStorage.setItem('oc-dev-reading', pinned);
    const pin = sessionStorage.getItem('oc-dev-reading');
    return pin === 'narrow' || pin === 'comfortable' ? pin : null;
  } catch {
    return null;
  }
}

/** Applies the saved reading width before the first paint and follows changes from every tab. */
export function startReadingWidthController(): void {
  const pin = readDevPin();
  try {
    apply(pin ?? (localStorage.getItem(CACHE_KEY) === 'narrow' ? 'narrow' : 'comfortable'));
  } catch {
    apply(pin ?? 'comfortable');
  }
  const remember = (settings: Settings): void => {
    try {
      localStorage.setItem(CACHE_KEY, settings.readingWidth);
    } catch {
      // The site may block storage; the width then applies a moment later from extension storage.
    }
    apply(pin ?? settings.readingWidth);
  };
  void getSettings().then(remember);
  onSettingsChanged(remember);
  followKeyHints(paintToggles);
}

/** Shows `width` and saves nothing, for a picker; null shows the width from before again. */
export function previewReadingWidth(width: ReadingWidth | null): void {
  widthBeforePreview ??= current;
  apply(width ?? widthBeforePreview);
  if (width === null) widthBeforePreview = null;
}

/** Saves `width` (the other width when omitted) and shows it at once; other tabs follow through the storage event. */
export function switchReadingWidth(width: ReadingWidth = current === 'narrow' ? 'comfortable' : 'narrow'): void {
  widthBeforePreview = null;
  apply(width);
  void saveSettings({ readingWidth: width });
}

/**
 * Switches like `switchReadingWidth` and says so in a pill at the bottom center for 2.5 s. For the key and the palette,
 * where the user is not looking at a reading width control and would not see a saved layout change otherwise.
 */
export function switchReadingWidthWithNotice(width?: ReadingWidth): void {
  if (isSplitDrawn()) {
    showNoticePill('Drag the divider to set the width');
    return;
  }
  switchReadingWidth(width);
  showNoticePill(`Reading width: ${current}`, READING_WIDTH_KEY);
}

/**
 * The two state reading width button of a reading page's tool row, `sm` (28 px) in a toolbar and `xs` (24 px) in a line
 * of text. Classic hides it (problem-page.css).
 */
export function readingWidthToggle(size: 'sm' | 'xs'): HTMLButtonElement {
  const button = el('button', {
    class: `oc-button oc-button--ghost oc-button--${size} oc-button--icon ${READING_WIDTH_TOGGLE}`,
    type: 'button',
    'aria-label': 'Reading width',
    onclick: byUser(() => {
      switchReadingWidth();
    }),
  });
  paintToggle(button);
  return button;
}
