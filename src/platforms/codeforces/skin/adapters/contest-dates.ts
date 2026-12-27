import { type DayAndClock, dayAndClock, formatShortDate } from '@/core/format/time';
import { parseContestListRoute } from '@/platforms/codeforces/page-routes';

import type { SkinAdapter } from './adapter';
import { instantOf, parseCodeforcesTitleTime, serverOffsetMinutes } from './codeforces-time';

const SYSTEM_TIME = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/;
const SECONDS = /\d:\d{2}:(\d{2})$/;
const QUESTION_TIME_CELL = 'tr.problem-question > td[data-oc-col="time"]';
const DATE_LISTS = /^\/(?:contests|gyms|groups)(?:\/|$)|^\/group\/[^/]+\/contests(?:\/|$)/;
const SITE_FORMAT_CLASSES = ['format-time', 'format-date'];

const pad = (value: number) => String(value).padStart(2, '0');

function zoneName(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const minutes = Math.abs(offset) % 60;
  return `UTC${offset < 0 ? '-' : '+'}${Math.floor(Math.abs(offset) / 60)}${minutes ? `:${pad(minutes)}` : ''}`;
}

export interface ShortDate extends DayAndClock {
  readonly short: string;
  readonly full: string;
  readonly iso: string;
}

/**
 * The shared short form (formatShortDate) of a Codeforces date in the browser's zone. A contest start adds its
 * weekday and keeps its date when it is today ("Tue, Dec 8, 14:00").
 * `serverOffset` is the zone of `text`; null reads it as local time. Returns null for text that is not a date.
 */
export function shortDate(
  text: string,
  now: Date,
  contestStart: boolean,
  serverOffset: number | null,
): ShortDate | null {
  const trimmed = text.trim();
  const system = SYSTEM_TIME.exec(trimmed);
  const wall = system
    ? new Date(Number(system[1]), Number(system[2]) - 1, Number(system[3]), Number(system[4]), Number(system[5]))
    : parseCodeforcesTitleTime(trimmed);
  if (!wall) return null;
  wall.setSeconds(Number(SECONDS.exec(trimmed)?.[1] ?? 0));
  const date = instantOf(wall, serverOffset);
  const parts = dayAndClock(date, now);
  const [weekday = '', monthDay = ''] = parts.day.split(', ');
  let short = formatShortDate(date, now);
  if (contestStart) {
    if (!short.includes(',')) short = `${monthDay}, ${short}`;
    short = `${weekday}, ${short}`;
  }
  const seconds = pad(date.getSeconds());
  const { clock } = parts;
  return {
    ...parts,
    short,
    full: `${weekday}, ${monthDay}, ${date.getFullYear()}, ${clock}:${seconds} ${zoneName(date)}`,
    iso: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${clock}:${seconds}`,
  };
}

/** The start of a contest list row, from its cell before or after {@link contestShortDates} rewrote it. */
export function startOfRow(cell: Element): ShortDate | null {
  const span = cell.querySelector('[data-oc-when], .format-time, .format-date');
  const offset = cell.ownerDocument.querySelector('meta[name="utc_offset"]')?.getAttribute('content');
  return shortDate(
    span?.getAttribute('data-oc-when') ?? span?.textContent ?? '',
    new Date(),
    true,
    serverOffsetMinutes(offset),
  );
}

/**
 * Rewrites the date cells of the contest, gym and group lists and the contest dashboard to the short form. It takes
 * the cell over from Codeforces' own formatter (which replaces the span with plain text on load) by moving its class
 * to `data-oc-when-class`, so it converts the zone itself.
 */
export const contestShortDates: SkinAdapter = {
  name: 'contest-short-dates',
  selector: `span.format-time, span.format-date, span.format-time-only, ${QUESTION_TIME_CELL}`,
  reason:
    'Codeforces prints every date as "Dec/19/2026 19:25"; the short form ("Dec 19, 19:25", "19:25" today) needs the current date and zone, which a stylesheet cannot read.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => DATE_LISTS.test(url.pathname) || parseContestListRoute(url.pathname) !== null,
  adapt(element) {
    if (element.matches(QUESTION_TIME_CELL)) {
      const text = [...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim());
      const offset = serverOffsetMinutes(
        element.ownerDocument.querySelector('meta[name="utc_offset"]')?.getAttribute('content'),
      );
      const formatted = text && shortDate(text.nodeValue ?? '', new Date(), false, offset);
      if (!text || !formatted) return;
      const span = element.ownerDocument.createElement('span');
      span.setAttribute('data-oc-when', text.nodeValue ?? '');
      span.setAttribute('data-oc-when-iso', formatted.iso);
      span.setAttribute('title', formatted.full);
      span.textContent = formatted.short;
      text.replaceWith(span);
      return;
    }
    if (element.hasAttribute('data-oc-when')) return;
    const original = element.textContent;
    if (element.classList.contains('format-time-only')) {
      if (!element.parentElement?.querySelector('[data-oc-when-iso]')) return;
      element.classList.remove('format-time-only');
      element.setAttribute('data-oc-when-class', 'format-time-only');
      element.setAttribute('data-oc-when', original);
      element.setAttribute('data-oc-when-merged', '');
      return;
    }
    const contestStart =
      element.closest('a[href*="timeanddate.com"]') !== null || element.closest('.contestList') !== null;
    const offset = serverOffsetMinutes(
      element.ownerDocument.querySelector('meta[name="utc_offset"]')?.getAttribute('content'),
    );
    const formatted = shortDate(original, new Date(), contestStart, offset);
    if (!formatted) return;
    const siteClass = SITE_FORMAT_CLASSES.find((name) => element.classList.contains(name)) ?? '';
    element.classList.remove(siteClass);
    element.setAttribute('data-oc-when-class', siteClass);
    element.setAttribute('data-oc-when', original);
    element.setAttribute('data-oc-when-iso', formatted.iso);
    if (element.hasAttribute('title')) element.setAttribute('data-oc-when-title', element.getAttribute('title') ?? '');
    element.setAttribute('title', formatted.full);
    if (!contestStart) {
      element.textContent = formatted.short;
      return;
    }
    const doc = element.ownerDocument;
    const parts = [
      ['data-oc-when-day', formatted.day],
      ['data-oc-when-sep', ', '],
      ['data-oc-when-clock', formatted.clock],
    ].map(([name = '', text = '']) => {
      const part = doc.createElement('span');
      part.setAttribute(name, '');
      part.textContent = text;
      return part;
    });
    if (formatted.year) {
      const year = doc.createElement('span');
      year.setAttribute('data-oc-when-year', '');
      year.textContent = `, ${formatted.year}`;
      parts[0]?.append(year);
      if (formatted.far) parts[2]?.setAttribute('data-oc-when-far', formatted.year);
    }
    element.replaceChildren(...parts);
  },
  revert(element) {
    const wrapped = element.matches(QUESTION_TIME_CELL) ? element.querySelector(':scope > span[data-oc-when]') : null;
    if (wrapped) {
      wrapped.replaceWith(element.ownerDocument.createTextNode(wrapped.getAttribute('data-oc-when') ?? ''));
      return;
    }
    const original = element.getAttribute('data-oc-when');
    if (original === null) return;
    if (!element.hasAttribute('data-oc-when-merged')) element.textContent = original;
    const title = element.getAttribute('data-oc-when-title');
    if (title === null) element.removeAttribute('title');
    else element.setAttribute('title', title);
    const siteClass = element.getAttribute('data-oc-when-class');
    if (siteClass) element.classList.add(siteClass);
    for (const name of [
      'data-oc-when',
      'data-oc-when-class',
      'data-oc-when-iso',
      'data-oc-when-title',
      'data-oc-when-merged',
    ]) {
      element.removeAttribute(name);
    }
  },
};
