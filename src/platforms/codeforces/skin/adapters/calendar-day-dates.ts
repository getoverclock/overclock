import type { SkinAdapter } from './adapter';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CODEFORCES_DAY = /^(\d{2})\/(\d{2})\/(\d{4})/;

const observers = new WeakMap<HTMLElement, MutationObserver>();

/** The design's date rule for a whole day: "Dec 19" this year, "Dec 19, 2025" in another year. */
export function formatShortDay(date: Date, now: Date): string {
  const day = `${MONTHS[date.getMonth()] ?? ''} ${String(date.getDate())}`;
  return date.getFullYear() === now.getFullYear() ? day : `${day}, ${String(date.getFullYear())}`;
}

/** Rewrites the leading "12/19/2026" of the calendar tooltip; returns false when the text has no such date. */
export function rewriteCalendarDay(tip: HTMLElement, now: Date): boolean {
  const text = tip.firstChild;
  if (text?.nodeType !== Node.TEXT_NODE) return false;
  const match = CODEFORCES_DAY.exec(text.textContent ?? '');
  if (!match) return false;
  const date = new Date(Number(match[3]), Number(match[1]) - 1, Number(match[2]));
  text.textContent = (text.textContent ?? '').replace(match[0], formatShortDay(date, now));
  return true;
}

/**
 * Writes the activity calendar's day tooltip in the design's date format. Codeforces reuses one tooltip element and
 * sets its text on every hover, so the adapter watches it.
 */
export const calendarDayDates: SkinAdapter = {
  name: 'calendar-day-dates',
  selector: '.svg-tip',
  reason:
    'Codeforces writes the calendar tooltip as "12/19/2026" from script on each hover; only a script can rewrite it.',
  looks: 'skinned',
  matches: (url) => url.pathname.startsWith('/profile/'),
  adapt(element) {
    if (observers.has(element)) return;
    rewriteCalendarDay(element, new Date());
    const observer = new MutationObserver(() => {
      rewriteCalendarDay(element, new Date());
    });
    observer.observe(element, { childList: true, characterData: true, subtree: true });
    observers.set(element, observer);
  },
  revert(element) {
    observers.get(element)?.disconnect();
    observers.delete(element);
  },
};
