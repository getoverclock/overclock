import type { SkinAdapter } from './adapter';
import { contestStartOf } from './post-contest-state';

/** What Codeforces sends, before its script writes the long form in the user's zone. */
const SENT_WORDS = /^[A-Z][a-z]{2}\/\d{2}\/\d{4} \d{2}:\d{2} \(Moscow time\)$/;

const twoDigits = (value: number): string => String(value).padStart(2, '0');

/** "UTC+5.5", as Codeforces' script writes a zone. */
function zoneWords(minutesEast: number): string {
  return `UTC${minutesEast < 0 ? '-' : '+'}${String(Math.abs(minutesEast) / 60)}`;
}

/**
 * Writes a round's start time in a post the way Codeforces' script does about 100 ms after the first paint. The long
 * form often takes one line more, which moved the rest of the post. The result is the script's own markup, so nothing
 * is left to undo, and the script finds no time to rewrite. Any other text stays for the script.
 */
export const contestTimeWords: SkinAdapter = {
  name: 'contest-time-words',
  selector: '.ttypography a.contest-time > .format-time-with-dow',
  reason: 'Codeforces writes the time as a short text and replaces it by a longer one after the first paint.',
  looks: 'skinned',
  adapt(element) {
    const link = element.parentElement;
    const doc = element.ownerDocument;
    if (!(link instanceof HTMLAnchorElement) || !SENT_WORDS.test(element.textContent.trim())) return;
    if (!doc.documentElement.lang.startsWith('en')) return;
    const start = contestStartOf(link);
    if (start === null) return;
    const date = new Date(start);
    const minutesEast = -date.getTimezoneOffset();
    if (minutesEast === 0) return;
    const day = date.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const zone = doc.createElement('sup');
    zone.className = 'tz-superscript';
    zone.title = 'timezone offset';
    zone.textContent = zoneWords(minutesEast);
    element.replaceWith(`${day} at ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`, zone);
  },
};
