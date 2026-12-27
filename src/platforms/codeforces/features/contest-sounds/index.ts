import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { playSound } from '@/core/sound/sound-player';
import { getContestInfo } from '@/platforms/codeforces/api/queries';
import {
  type ContestCue,
  contestCueKey,
  type ContestPage,
  cueOnTime,
  END_CUES,
  isCountdownPage,
  parseContestPage,
  readCountdownSeconds,
  readStartCountdownSeconds,
  runningContestClock,
  START_CUES,
  upcomingCues,
} from '@/platforms/codeforces/contest-clock';
import { claimContestCueOnce } from '@/platforms/codeforces/contest-sound-claim';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';
import { soundPreferencesFrom } from '@/settings/sound-settings';

/** Codeforces' countdown ticks again about a second after a hidden tab comes back. */
const COUNTDOWN_RESYNC_MS = 1100;

async function playCue(page: ContestPage, cue: ContestCue): Promise<void> {
  if (await claimContestCueOnce(contestCueKey(page, cue))) playSound(cue.moment);
}

/**
 * Arms one timer per cue still ahead of `target` (a time in milliseconds), and arms them again from `reread` when a
 * hidden tab comes back. One timer per cue, not a ticking interval, because browsers hold back repeating timers in
 * hidden tabs, and a contest tab is often hidden behind the editor.
 */
function armCues(page: ContestPage, cues: readonly ContestCue[], target: number, reread: () => number | null): void {
  let timers: ReturnType<typeof setTimeout>[] = [];
  const secondsLeft = (): number => (target - Date.now()) / 1000;
  const arm = (): void => {
    for (const timer of timers) clearTimeout(timer);
    timers = upcomingCues(cues, secondsLeft()).map(({ cue, waitMs }) =>
      setTimeout(() => {
        if (cueOnTime(cue, secondsLeft())) void playCue(page, cue);
      }, waitMs),
    );
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    setTimeout(() => {
      const left = reread();
      if (left !== null) target = Date.now() + left * 1000;
      arm();
    }, COUNTDOWN_RESYNC_MS);
  });
  arm();
}

async function secondsToStart(page: ContestPage): Promise<number | null> {
  const left = readStartCountdownSeconds();
  if (left !== null || page.gym) return left;
  const info = (await getContestInfo().catch(() => null))?.value[page.contestId];
  const start = info?.[1] ?? 0;
  return start * 1000 > Date.now() ? start - Date.now() / 1000 : null;
}

async function watchContest(page: ContestPage, countdown: boolean): Promise<void> {
  await whenDocumentReady();
  if (countdown) {
    const left = await secondsToStart(page);
    if (left !== null) armCues(page, START_CUES, Date.now() + left * 1000, () => readStartCountdownSeconds());
    return;
  }
  const clock = await runningContestClock(page);
  if (clock) armCues(page, END_CUES, clock.endsAt, () => readCountdownSeconds(page));
}

const contestSoundsOn = (settings: Settings): boolean => {
  const preferences = soundPreferencesFrom(settings);
  return preferences.enabled && preferences.groups.contest;
};

/** Contest moments: 10 s before the start, the start, 5 min and 1 min left, and the end, each once in one tab. */
export const contestSounds: ContentFeature = {
  name: 'contest-sounds',
  topFrameOnly: true,
  matches: (url) => parseContestPage(url.pathname) !== null,
  async start(url) {
    const page = parseContestPage(url.pathname);
    if (!page) return;
    let started = false;
    const begin = (settings: Settings): void => {
      if (started || !contestSoundsOn(settings)) return;
      started = true;
      void watchContest(page, isCountdownPage(url.pathname));
    };
    begin(await getSettings());
    onSettingsChanged(begin);
  },
};
