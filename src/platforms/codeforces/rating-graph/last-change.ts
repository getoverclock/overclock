import { HERO_LAST_CHANGE_AGE_ATTRIBUTE, STALE_CHANGE_DAYS } from '@/platforms/codeforces/profile-contract';

import { type GraphContest, HERO_LAST_CHANGE_ATTRIBUTE, monthYear } from './model';

const DAY = 86_400_000;

/** Calendar days between two times, on the person's own clock; a time in the future counts as today. */
export function daysBetween(then: number, now: number): number {
  const midnight = (time: number): number => new Date(time).setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((midnight(now) - midnight(then)) / DAY));
}

/** The age of a rating change as the profile card shows it: "today", "3 d ago", "2 w ago", "5 mo ago", "2 y ago". */
export function changeAge(days: number): string {
  if (days === 0) return 'today';
  if (days < 14) return `${String(days)} d ago`;
  if (days < 60) return `${String(Math.floor(days / 7))} w ago`;
  const months = Math.floor(days / 30);
  return months < 24 ? `${String(months)} mo ago` : `${String(Math.max(2, Math.floor(days / 365)))} y ago`;
}

export type ChangeTone = 'up' | 'down' | 'flat' | 'stale';

export function changeTone(change: number, days: number): ChangeTone {
  if (days > STALE_CHANGE_DAYS) return 'stale';
  return change === 0 ? 'flat' : change > 0 ? 'up' : 'down';
}

/** A signed change with a true minus sign, or "0". */
export function signedChange(change: number): string {
  return change > 0 ? `+${String(change)}` : String(change).replace('-', '\u2212');
}

/** Fills the profile card's last rating change, its age, its tone and the full sentence in its tooltip. */
export function describeLastChange(contests: readonly GraphContest[], now: number): void {
  const last = contests.findLast((contest) => contest.rated);
  const chip = document.querySelector<HTMLElement>(`[${HERO_LAST_CHANGE_ATTRIBUTE}]`);
  const age = document.querySelector<HTMLElement>(`[${HERO_LAST_CHANGE_AGE_ATTRIBUTE}]`);
  if (!last || !chip || !age?.parentElement) return;
  const days = daysBetween(last.time, now);
  chip.textContent = signedChange(last.change);
  age.textContent = changeAge(days);
  age.parentElement.dataset.ocTone = changeTone(last.change, days);
  age.parentElement.title = `Last rated contest: ${signedChange(last.change)} on ${String(new Date(last.time).getDate())} ${monthYear(last)}, ${last.name}`;
}
