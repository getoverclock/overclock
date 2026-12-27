import { formatShortDate } from '@/core/format/time';

import type { SkinAdapter } from './adapter';
import { parseCodeforcesTitleTime } from './codeforces-time';

const originalTexts = new WeakMap<Text, string>();

/** The text node with the time that Codeforces' zone script writes right before its "UTC+5.5" superscript. */
function timeTextBefore(zone: HTMLElement): Text | null {
  const previous = zone.previousSibling;
  return previous instanceof Text ? previous : null;
}

/** Writes submission times in the status tables in the design's date format; the cell title keeps the full value. */
export const tableShortDates: SkinAdapter = {
  name: 'table-short-dates',
  selector: '.status-frame-datatable sup.tz-superscript',
  reason:
    'Codeforces writes submission times as "Dec/19/2026 21:56" text plus a zone superscript after load; the design shows one short form, which only a script can write.',
  looks: 'skinned',
  adapt(zone) {
    const text = timeTextBefore(zone);
    if (!text || originalTexts.has(text)) return;
    const original = text.data;
    const date = parseCodeforcesTitleTime(original.trim());
    if (!date) return;
    originalTexts.set(text, original);
    zone.parentElement?.setAttribute('title', `${original.trim()} ${zone.textContent}`);
    text.data = formatShortDate(date, new Date());
  },
  revert(zone) {
    const text = timeTextBefore(zone);
    const original = text ? originalTexts.get(text) : undefined;
    if (!text || original === undefined) return;
    originalTexts.delete(text);
    text.data = original;
    zone.parentElement?.removeAttribute('title');
  },
};
