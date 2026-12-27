import type { SkinAdapter } from './adapter';
import { CLOCK_SHOWN_FOR_MS, formatExactTime, formatPostDate, readCodeforcesTime } from './codeforces-time';

const EXACT_CLASS = 'oc-post-time-exact';

const originalTexts = new WeakMap<HTMLElement, string>();

/**
 * Writes the time in a post's byline, in the user's zone. In a feed a post younger than 7 days keeps Codeforces' own
 * words ("15 hours ago"), so the text is there at first paint and in the page's language; an older post, and every
 * post on its own page, shows the short date. The exact time with its zone is the title of the shown text, and follows
 * it as text for screen readers, which do not read the title of a plain span. Codeforces' script rewrites the title of
 * the outer element after load, and reads an English date in the Russian order, so that title stays its own.
 */
export const bylineTimes: SkinAdapter = {
  name: 'byline-times',
  selector: '.topic > .info > .format-humantime',
  reason: 'Only a script can tell the age of a post, and the exact time stands only in a title, in the server zone.',
  looks: 'skinned',
  when: 'parsed',
  adapt(element) {
    if (originalTexts.has(element)) return;
    const doc = element.ownerDocument;
    const now = new Date();
    const date = readCodeforcesTime(element.title, doc);
    if (!date) return;
    const original = element.textContent;
    originalTexts.set(element, original);
    const inFeed = !location.pathname.includes('/blog/entry/');
    const isRecent = now.getTime() - date.getTime() < CLOCK_SHOWN_FOR_MS;
    const exact = formatExactTime(date);
    const shown = doc.createElement('span');
    shown.title = exact;
    shown.textContent = inFeed && isRecent ? original : formatPostDate(date, now);
    const spoken = doc.createElement('span');
    spoken.className = EXACT_CLASS;
    spoken.textContent = `, ${exact}`;
    element.replaceChildren(shown, spoken);
  },
  revert(element) {
    const original = originalTexts.get(element);
    if (original === undefined) return;
    originalTexts.delete(element);
    element.textContent = original;
  },
};
