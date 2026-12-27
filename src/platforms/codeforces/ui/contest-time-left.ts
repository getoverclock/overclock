import { el } from '@/core/dom/create-element';
import {
  contestLineTone,
  type ContestPage,
  contestTimeLeft,
  knownContestEnd,
  readCountdownSeconds,
} from '@/platforms/codeforces/contest-clock';
import type { ProblemRoute } from '@/platforms/codeforces/page-routes';
import { getSettings, onSettingsChanged } from '@/settings/settings';

const UPDATE_MS = 1000;
/** Codeforces' countdown ticks again about a second after a hidden tab comes back. */
const COUNTDOWN_RESYNC_MS = 1100;

/** The time left in the contest, as text, for the Zen bar and the tab row of a split layout. */
export interface ContestTimeLeftLabel {
  readonly element: HTMLElement;
  /** Its place came into view: shows the time while a contest runs for the user and `contestTimeLine` is on. */
  start(): void;
  /** Its place went out of view: nothing ticks after this. */
  stop(): void;
}

export function contestTimeLeftLabel({ kind, contestId }: ProblemRoute): ContestTimeLeftLabel {
  const page: ContestPage | null = kind === 'contest' || kind === 'gym' ? { contestId, gym: kind === 'gym' } : null;
  const element = el('span', { class: 'oc-zen-bar__clock', role: 'timer', title: 'Contest time left', hidden: true });
  let endsAt = 0;
  let ticking: ReturnType<typeof setInterval> | undefined;
  let stopFollowing: (() => void) | null = null;

  const end = (): void => {
    clearInterval(ticking);
    ticking = undefined;
    element.hidden = true;
  };
  const paint = (): void => {
    const left = (endsAt - Date.now()) / 1000;
    if (left <= 0) {
      end();
      return;
    }
    const text = `${contestTimeLeft(left)} left`;
    if (element.textContent !== text) element.textContent = text;
    const tone = contestLineTone(left);
    if (element.dataset.ocTone !== tone) element.dataset.ocTone = tone;
  };
  const follow = (wanted: boolean): void => {
    if (!wanted) end();
    if (!wanted || !page || !stopFollowing || ticking !== undefined) return;
    const known = knownContestEnd(page);
    if (known === null) return;
    endsAt = known;
    element.hidden = false;
    ticking = setInterval(paint, UPDATE_MS);
    paint();
  };
  const onVisible = (): void => {
    if (!page || ticking === undefined || document.visibilityState !== 'visible') return;
    setTimeout(() => {
      const left = readCountdownSeconds(page);
      if (left !== null) endsAt = Date.now() + left * 1000;
    }, COUNTDOWN_RESYNC_MS);
  };

  return {
    element,
    start() {
      if (!page || stopFollowing) return;
      const unsubscribe = onSettingsChanged(({ contestTimeLine }) => {
        follow(contestTimeLine);
      });
      document.addEventListener('visibilitychange', onVisible);
      stopFollowing = () => {
        unsubscribe();
        document.removeEventListener('visibilitychange', onVisible);
      };
      void getSettings().then(({ contestTimeLine }) => {
        follow(contestTimeLine);
      });
    },
    stop() {
      stopFollowing?.();
      stopFollowing = null;
      end();
    },
  };
}
