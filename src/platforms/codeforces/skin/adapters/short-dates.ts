import { formatShortDate } from '@/core/format/time';

import type { SkinAdapter } from './adapter';
import { formatExactTime, formatPostDate, readCodeforcesTime } from './codeforces-time';

const originalTexts = new WeakMap<HTMLElement, string>();

/** In a talk the hour of an old message still tells which message is meant. */
const TALKS = '.talks-list, .usertalks';

/**
 * Writes post, comment and talk times in the design's date format and the user's zone. The shown text has its own
 * title with the same time in full: Codeforces' script rewrites the title of the outer element after load, and reads
 * an English date in the Russian order. The message window takes the
 * instant from `data-oc-time`. The time in a post's byline belongs to the byline-times adapter.
 */
export const communityShortDates: SkinAdapter = {
  name: 'community-short-dates',
  selector:
    ".topic .format-humantime:not(.topic > .info > *), .meta .format-humantime, .comment-table .format-humantime, .talks-list .format-humantime, .usertalks .format-humantime, #pageContent > [style*='margin:3em 1em'] .format-humantime, ._catalogBlogEntry .format-humantime, ._CatalogHistorySidebarFrame_item .format-humantime",
  reason:
    'Codeforces prints relative times ("3 weeks ago") as text; the design shows one absolute short form, which only a script can write.',
  looks: 'skinned',
  when: 'parsed',
  adapt(element) {
    if (originalTexts.has(element)) return;
    const date = readCodeforcesTime(element.title, element.ownerDocument);
    if (!date) return;
    originalTexts.set(element, element.textContent);
    const now = new Date();
    const shown = element.ownerDocument.createElement('span');
    shown.title = formatExactTime(date);
    shown.dataset.ocTime = date.toISOString();
    shown.textContent = element.closest(TALKS) ? formatShortDate(date, now) : formatPostDate(date, now);
    element.replaceChildren(shown);
  },
  revert(element) {
    const original = originalTexts.get(element);
    if (original === undefined) return;
    originalTexts.delete(element);
    element.textContent = original;
  },
};
