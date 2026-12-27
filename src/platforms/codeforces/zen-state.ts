import { flagsOnPage } from '@/core/availability/page-start';
import { settingFlag } from '@/core/availability/remote-flags';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { editingSurfaceOf, isTypingField } from '@/platforms/codeforces/shortcut-keys';
import { DEFAULT_SETTINGS, type ZenItems } from '@/settings/settings';

/** The site's own `localStorage` keeps Zen and its items, so the first paint of a problem page is already Zen. */
export const ZEN_CACHE_KEY = 'oc-zen';

const ITEM_WORDS: Readonly<Record<keyof ZenItems, string>> = {
  problemLetters: 'letters',
  timer: 'timer',
  timerWhileReading: 'timer-reading',
  submitStrip: 'strip',
  ratingAndTags: 'facts',
  hideBarWhileReading: 'autohide',
};

/**
 * The value of `data-oc-zen` on the root: `on` and one word per item that is on, so a stylesheet tests an item with
 * `[data-oc-zen~=strip]`.
 */
export function zenRootValue(items: ZenItems): string {
  return [
    'on',
    ...Object.entries(ITEM_WORDS).flatMap(([item, word]) => (items[item as keyof ZenItems] ? [word] : [])),
  ].join(' ');
}

/** True on the pages Zen applies to: problem pages of the problemset, contests, gyms and groups. */
export function isZenPage(path: string): boolean {
  return parseProblemRoute(path) !== null;
}

/** The items saved with the last Zen choice in this browser, or `null` when Zen was off. */
export function readCachedZen(): ZenItems | null {
  if (flagsOnPage().has(settingFlag('zenMode'))) return null;
  try {
    const cached = localStorage.getItem(ZEN_CACHE_KEY);
    if (!cached) return null;
    return { ...DEFAULT_SETTINGS.zenItems, ...(JSON.parse(cached) as Partial<ZenItems>) };
  } catch {
    return null;
  }
}

/** Saves the choice for the next page load; `null` turns Zen off. */
export function cacheZen(items: ZenItems | null): void {
  if (items) localStorage.setItem(ZEN_CACHE_KEY, JSON.stringify(items));
  else localStorage.removeItem(ZEN_CACHE_KEY);
}

/** Sets or removes `data-oc-zen` on the root; returns true when the value changed. */
export function applyZenToRoot(items: ZenItems | null, root: HTMLElement = document.documentElement): boolean {
  const value = items ? zenRootValue(items) : null;
  if (root.getAttribute('data-oc-zen') === value) return false;
  if (value === null) root.removeAttribute('data-oc-zen');
  else root.setAttribute('data-oc-zen', value);
  return true;
}

/**
 * True when a paste belongs to the submit strip: Zen shows the strip and no field has the focus, so the paste would
 * otherwise go nowhere. A paste on a button of a note was meant for the note, and must not replace the solution.
 */
export function pasteBelongsToStrip(root: Element, focused: Element | null): boolean {
  return (
    root.matches('[data-oc-zen~=strip]') && !isTypingField(focused) && !editingSurfaceOf(focused)?.matches('.oc-note')
  );
}
