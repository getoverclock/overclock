import type { Settings } from '@/settings/settings';

import { dayAfter, utcDay } from './days';

/**
 * `ask` asks everyone before anything is counted: the Chrome Web Store wants an affirmative consent for every kind of
 * user data (D237). `notice` would tell people and count until they turn it off, except in the time zones below.
 */
const TELEMETRY_CONSENT_MODE: ConsentMode = 'ask';

export type ConsentMode = 'notice' | 'ask';

/** The setting `usageCounts`: `unset` until the person answers the notice or uses the switch. */
export type UsageCounts = Settings['usageCounts'];

const zones = (area: string, names: string): string[] => names.split(' ').map((name) => `${area}/${name}`);

/** Time zones of the EU, the EEA and the UK, where Overclock asks before it counts or sends anything. */
const ASK_FIRST_TIME_ZONES: ReadonlySet<string> = new Set([
  ...zones(
    'Europe',
    'Amsterdam Athens Berlin Bratislava Brussels Bucharest Budapest Busingen Copenhagen Dublin Helsinki Lisbon Ljubljana Luxembourg Madrid Malta Mariehamn Nicosia Oslo Paris Prague Riga Rome Sofia Stockholm Tallinn Vaduz Vienna Vilnius Warsaw Zagreb',
  ),
  ...zones('Europe', 'London Jersey Guernsey Isle_of_Man Gibraltar'),
  ...zones('Atlantic', 'Azores Canary Madeira Reykjavik'),
  'Africa/Ceuta',
  ...zones('Asia', 'Nicosia Famagusta'),
  'Arctic/Longyearbyen',
  ...zones('America', 'Cayenne Guadeloupe Martinique Marigot'),
  ...zones('Indian', 'Reunion Mayotte'),
]);

/** The consent mode for a device in `timeZone`. The check runs on the device and is never sent. */
export function consentMode(
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  everyone: ConsentMode = TELEMETRY_CONSENT_MODE,
): ConsentMode {
  return everyone === 'ask' || ASK_FIRST_TIME_ZONES.has(timeZone) ? 'ask' : 'notice';
}

/** What the switch shows: on after a yes, and in notice mode also before any answer. */
export const isSwitchedOn = (usage: UsageCounts, mode: ConsentMode): boolean =>
  usage === 'on' || (usage === 'unset' && mode === 'notice');

/**
 * Whether Overclock may count at all: after a yes, or in notice mode once the notice was shown. `noticeAt` is the time
 * in ms the notice was first in front of the person in this browser, or of the first use after a yes; 0 before.
 */
export const mayCount = (usage: UsageCounts, mode: ConsentMode, noticeAt: number): boolean =>
  isSwitchedOn(usage, mode) && (usage === 'on' || noticeAt > 0);

const DAY_MS = 86_400_000;

/** The time before which nothing leaves, whatever the answer: 24 hours after the notice was first shown. */
export const quietUntil = (noticeAt: number): number => noticeAt + DAY_MS;

/** Whether a ping may leave at the time `now`. */
export const maySend = (usage: UsageCounts, mode: ConsentMode, noticeAt: number, now: number): boolean =>
  mayCount(usage, mode, noticeAt) && noticeAt > 0 && now >= quietUntil(noticeAt);

/** An unanswered notice shows again for this long after its first showing. Then it counts as told. */
const NOTICE_MS = 3 * DAY_MS;
const ASK_AT_MOST = 3;
const DAYS_BETWEEN_ASKS = 7;

/** Whether the notice or the ask card is due: the notice for 3 days, the ask on two later days a week apart. */
export function isNoticeDue(
  usage: UsageCounts,
  mode: ConsentMode,
  { noticeAt, noticeDays }: { readonly noticeAt: number; readonly noticeDays: readonly string[] },
  now: number,
): boolean {
  if (usage !== 'unset') return false;
  if (mode === 'notice') return noticeAt === 0 || now < noticeAt + NOTICE_MS;
  const last = noticeDays.at(-1);
  if (last === undefined) return true;
  return noticeDays.length < ASK_AT_MOST && utcDay(new Date(now)) >= dayAfter(last, DAYS_BETWEEN_ASKS);
}
