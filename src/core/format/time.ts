const SECONDS_PER_DAY = 86_400;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats a past time in milliseconds as "5 min ago", "yesterday", "1 month ago". A count that rounds up to the next
 * unit is told in that unit: 59.5 minutes is "1 h ago", never "60 min ago".
 */
export function timeAgo(timestampMs: number, now = Date.now()): string {
  const seconds = Math.round((now - timestampMs) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes.toString()} min ago`;
  const hours = Math.round(seconds / 3600);
  if (hours < 24) return `${hours.toString()} h ago`;
  const days = Math.round(seconds / SECONDS_PER_DAY);
  if (days < 45) return days === 1 ? 'yesterday' : `${days.toString()} days ago`;
  const months = Math.round(days / 30.4);
  if (months < 12) return months === 1 ? '1 month ago' : `${months.toString()} months ago`;
  const years = Math.round(days / 365);
  return years === 1 ? 'a year ago' : `${years.toString()} years ago`;
}

/** Formats a past time in milliseconds for a narrow column: "now", "4m", "9h", "12d", "3mo", "2y". */
export function timeAgoShort(timestampMs: number, now = Date.now()): string {
  const minutes = Math.round((now - timestampMs) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes.toString()}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours.toString()}h`;
  const days = Math.round(hours / 24);
  if (days < 45) return `${days.toString()}d`;
  const months = Math.round(days / 30.4);
  return months < 12 ? `${months.toString()}mo` : `${Math.round(days / 365).toString()}y`;
}

/** Formats a Unix time in seconds as a short local date, for example "5 Mar 2025". */
export function formatDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Returns the local calendar day of a Unix time in seconds as `YYYY-MM-DD`. */
export function dayKey(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear().toString()}-${month}-${day}`;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** The design's one date rule: "19:25" today, "Dec 19, 19:25" this year, "Dec 19, 2025" in another year. */
export function formatShortDate(date: Date, now: Date): string {
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const day = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
  if (date.toDateString() === now.toDateString()) return time;
  if (date.getFullYear() === now.getFullYear()) return `${day}, ${time}`;
  return `${day}, ${date.getFullYear()}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** A moment in the days ahead: "Today, 20:05", "Tomorrow, 20:05", "Fri, 17:35" within a week, then "Jan 9, 17:35". */
export function formatComingTime(date: Date, now: Date): string {
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const midnight = (day: Date): number => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  // Rounded, because a day with a clock change has 23 or 25 hours.
  const days = Math.round((midnight(date) - midnight(now)) / (SECONDS_PER_DAY * 1000));
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Tomorrow, ${time}`;
  if (days > 1 && days < 7) return `${WEEKDAYS[date.getDay()]}, ${time}`;
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${time}`;
}

const HALF_YEAR_MS = 183 * 24 * 60 * 60 * 1000;

export interface DayAndClock {
  /** "Tue, Jan 5"; the year is apart, so a layout can leave it out. */
  readonly day: string;
  /** The year when it is not this one. */
  readonly year: string;
  /** True when a reader needs the year: the date is more than half a year away. */
  readonly far: boolean;
  readonly clock: string;
}

const monthDayOf = (date: Date): string => `${MONTHS[date.getMonth()] ?? ''} ${String(date.getDate())}`;

/** The day, the year and the clock of a moment, in the browser's zone. */
export function dayAndClock(date: Date, now: Date): DayAndClock {
  const year = date.getFullYear() === now.getFullYear() ? '' : String(date.getFullYear());
  return {
    day: `${WEEKDAYS[date.getDay()] ?? ''}, ${monthDayOf(date)}`,
    year,
    far: year !== '' && Math.abs(date.getTime() - now.getTime()) > HALF_YEAR_MS,
    clock: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}
