import { whenDocumentReady } from '@/core/dom/document-ready';
import { redrawForSettingsView, setSettingsView, type Settings } from '@/settings/settings';

import { type ContestInfoById, peekContestInfo } from './api/queries';
import { parseContestPage, readCountdownSeconds } from './contest-clock';
import { currentHandle } from './session';
import { knownHandle } from './signed-in-account';

const RUN_ENDS_KEY = 'oc-virtual-run-ends-at';
/** No virtual run is longer than this, so a wrong value cannot hide ratings for days. */
const LONGEST_RUN_SECONDS = 24 * 3600;
/** Browsers fire a timer at once when it waits longer than this. */
const LONGEST_TIMER_MS = 2 ** 31 - 1;

/**
 * Seconds left of the person's own virtual run on a contest page, or null. The page counts down to the end of a round
 * that the catalog has as over, and only a virtual participant sees that countdown.
 */
export function virtualSecondsLeft(
  contestId: number,
  countdown: number | null,
  contests: ContestInfoById | null,
  now: number,
): number | null {
  const info = contests?.[contestId];
  if (!info || !countdown || countdown > LONGEST_RUN_SECONDS) return null;
  const [lengthSeconds, startSeconds, , finished] = info;
  const over = finished === 1 || (startSeconds > 0 && (startSeconds + lengthSeconds) * 1000 <= now);
  return over ? countdown : null;
}

/** The settings a page works with: ratings hidden while a virtual run of the person goes on, if they asked for that. */
export function settingsDuringRun(settings: Settings, runEndsAt: number, now: number): Settings {
  return settings.hideRatingsInVirtual && runEndsAt > now ? { ...settings, ratingDisplay: 'hidden' } : settings;
}

/**
 * The end of the run of the signed-in account. Stored with its handle: another account is in no run. A value of version 1
 * or 2 has no handle until {@link claimVirtualRun}.
 */
function runEndsAt(): number {
  try {
    const [endsAt, handle] = localStorage.getItem(RUN_ENDS_KEY)?.split(':') ?? [];
    const own = knownHandle().toLowerCase();
    return own && (handle ?? own) === own ? Number(endsAt) || 0 : 0;
  } catch {
    // The browser blocks the storage of the site. The settings of every page go through here.
    return 0;
  }
}

/** Gives a run that names no account to `handle`. */
export function claimVirtualRun(handle: string): void {
  try {
    const stored = localStorage.getItem(RUN_ENDS_KEY);
    if (stored && handle && !stored.includes(':'))
      localStorage.setItem(RUN_ENDS_KEY, `${stored}:${handle.toLowerCase()}`);
  } catch {
    // The site may block storage; there is no stored run then.
  }
}

/** Whether a virtual run of the person goes on now, as its contest page last said. */
export const isInVirtualRun = (): boolean => runEndsAt() > Date.now();

/**
 * Hides ratings on every Codeforces page while the person's own virtual contest runs. The saved choice never changes,
 * so it is back when the run ends. The end time comes from the contest page and the cached catalog; no request is made.
 */
export function startVirtualContestHiding(): void {
  setSettingsView((settings) => settingsDuringRun(settings, runEndsAt(), Date.now()));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const follow = (): void => {
    clearTimeout(timer);
    const left = runEndsAt() - Date.now();
    if (left > 0 && left < LONGEST_TIMER_MS) timer = setTimeout(redrawForSettingsView, left + 1000);
  };
  follow();
  window.addEventListener('storage', (event) => {
    if (event.key !== RUN_ENDS_KEY) return;
    follow();
    redrawForSettingsView();
  });
  const wasHiding = isInVirtualRun();
  void whenDocumentReady().then(() => {
    // Before the header was parsed, the account of the last page counted.
    if (isInVirtualRun() === wasHiding) return;
    follow();
    redrawForSettingsView();
  });
  const page = parseContestPage(location.pathname);
  if (!page || page.gym) return;
  void whenDocumentReady().then(async () => {
    const contests = (await peekContestInfo())?.value ?? null;
    const left = virtualSecondsLeft(page.contestId, readCountdownSeconds(page), contests, Date.now());
    if (left === null) return;
    const wasRunning = runEndsAt() > Date.now();
    localStorage.setItem(RUN_ENDS_KEY, `${String(Date.now() + left * 1000)}:${currentHandle().toLowerCase()}`);
    follow();
    if (!wasRunning) redrawForSettingsView();
  });
}
