import { formatShortDate } from '@/core/format/time';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const UTC_OFFSET = /^([+-])(\d{1,2}):(\d{2})$/;
/** The zone Codeforces' own script adds when it has moved a time into the user's zone: "UTC+5.5". */
const ZONE_SUFFIX = /UTC([+-]\d+(?:\.\d+)?)\s*$/;

/** A post or comment older than this shows its day alone: the hour no longer helps, and the hover text has it. */
export const CLOCK_SHOWN_FOR_MS = 7 * 86_400_000;

/** Reads the absolute time Codeforces puts in the title: "Dec/01/2026 19:25" (English) or "01.12.2026 19:25". */
export function parseCodeforcesTitleTime(title: string): Date | null {
  const english = /^([A-Z][a-z]{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/.exec(title);
  if (english) {
    const month = MONTHS.indexOf(english[1] ?? '');
    if (month < 0) return null;
    return new Date(Number(english[3]), month, Number(english[2]), Number(english[4]), Number(english[5]));
  }
  const dotted = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})/.exec(title);
  if (!dotted) return null;
  return new Date(Number(dotted[3]), Number(dotted[2]) - 1, Number(dotted[1]), Number(dotted[4]), Number(dotted[5]));
}

/** Minutes east of UTC from Codeforces' `<meta name="utc_offset" content="+03:00">`, the zone its dates are printed in. */
export function serverOffsetMinutes(content: string | null | undefined): number | null {
  const match = UTC_OFFSET.exec(content?.trim() ?? '');
  if (!match) return null;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/** The instant whose clock in the zone `offsetMinutes` east of UTC reads as `wall` does in the browser's zone. */
export function instantOf(wall: Date, offsetMinutes: number | null): Date {
  if (offsetMinutes === null) return wall;
  return new Date(
    Date.UTC(
      wall.getFullYear(),
      wall.getMonth(),
      wall.getDate(),
      wall.getHours(),
      wall.getMinutes(),
      wall.getSeconds(),
    ) -
      offsetMinutes * 60_000,
  );
}

/** The instant a title of `doc` names. A title that carries its zone is read in it, any other in the server's. */
export function readCodeforcesTime(title: string, doc: Document): Date | null {
  const wall = parseCodeforcesTitleTime(title);
  if (!wall) return null;
  const suffix = ZONE_SUFFIX.exec(title);
  const offset = suffix
    ? Number(suffix[1]) * 60
    : serverOffsetMinutes(doc.querySelector('meta[name="utc_offset"]')?.getAttribute('content'));
  return instantOf(wall, offset);
}

/** "Dec 13", with the year when it is not this one. */
export function formatDay(date: Date, now: Date): string {
  const day = `${MONTHS[date.getMonth()] ?? ''} ${String(date.getDate())}`;
  return date.getFullYear() === now.getFullYear() ? day : `${day}, ${String(date.getFullYear())}`;
}

/** The date of a post or a comment: the shared short form, without the clock once it is 7 days old. */
export function formatPostDate(date: Date, now: Date): string {
  return now.getTime() - date.getTime() < CLOCK_SHOWN_FOR_MS ? formatShortDate(date, now) : formatDay(date, now);
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** The exact time with its zone, for hover text and screen readers: "Sun, Dec 13, 2026, 22:38 UTC+5:30". */
export function formatExactTime(date: Date): string {
  const east = -date.getTimezoneOffset();
  const minutes = Math.abs(east) % 60;
  const zone = `UTC${east < 0 ? '-' : '+'}${String(Math.floor(Math.abs(east) / 60))}${minutes ? `:${pad(minutes)}` : ''}`;
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()] ?? '';
  const day = `${MONTHS[date.getMonth()] ?? ''} ${String(date.getDate())}, ${String(date.getFullYear())}`;
  return `${weekday}, ${day}, ${pad(date.getHours())}:${pad(date.getMinutes())} ${zone}`;
}
