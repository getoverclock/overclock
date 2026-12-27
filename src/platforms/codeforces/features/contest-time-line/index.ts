import { el } from '@/core/dom/create-element';
import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import {
  type ContestClock,
  contestLineLabel,
  contestLineTone,
  type ContestPage,
  contestShareGone,
  myRankWords,
  parseContestPage,
  readCountdownSeconds,
  runningContestClock,
} from '@/platforms/codeforces/contest-clock';
import { getSettings, onSettingsChanged } from '@/settings/settings';

const FILL_UPDATE_MS = 5000;
const LABEL_UPDATE_MS = 1000;
/** The pointer opens the label within this many pixels of the top of the window. */
const LABEL_ZONE_PX = 10;
/** Codeforces' countdown ticks again about a second after a hidden tab comes back. */
const COUNTDOWN_RESYNC_MS = 1100;

interface ContestLine {
  setLength(seconds: number): void;
  remove(): void;
}

/** Draws the line until the contest ends. */
function mountContestLine(page: ContestPage, clock: ContestClock, showRank: () => boolean): ContestLine {
  let { endsAt, lengthSeconds } = clock;
  let tone = '';
  let minute = -1;
  let open = false;
  let labelTimer: ReturnType<typeof setInterval> | undefined;
  const fill = el('div', { class: 'oc-contest-line__fill' });
  const label = el('div', { class: 'oc-contest-line__label', 'aria-hidden': 'true' });
  const line = el(
    'div',
    {
      class: 'oc oc-contest-line',
      role: 'progressbar',
      'aria-label': 'Contest time',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      tabindex: 0,
    },
    [fill, label],
  );
  const secondsLeft = (): number => (endsAt - Date.now()) / 1000;
  const shareGone = (left: number): number | null =>
    lengthSeconds === null ? null : contestShareGone(lengthSeconds, left);

  const paintLabel = (): void => {
    const left = secondsLeft();
    const share = shareGone(left);
    label.textContent = contestLineLabel(left, share) + (showRank() ? myRankWords(page.contestId) : '');
    const place = (share ?? 0.5) * 100;
    label.style.left = `${String(place)}%`;
    label.style.translate = `${String(-place)}% 0`;
  };
  const setOpen = (next: boolean): void => {
    if (next === open) return;
    open = next;
    line.toggleAttribute('data-oc-open', open);
    clearInterval(labelTimer);
    if (!open) return;
    paintLabel();
    labelTimer = setInterval(paintLabel, LABEL_UPDATE_MS);
  };

  const paintFill = (): void => {
    const left = secondsLeft();
    if (left <= 0) {
      stop();
      return;
    }
    const share = shareGone(left);
    line.toggleAttribute('data-oc-length-unknown', share === null);
    fill.style.transform = `scaleX(${String(share ?? 1)})`;
    const nextTone = contestLineTone(left);
    if (nextTone !== tone) line.dataset.ocTone = tone = nextTone;
    const nowMinute = Math.floor(Date.now() / 60_000);
    if (nowMinute !== minute) {
      minute = nowMinute;
      if (share !== null) line.setAttribute('aria-valuenow', String(Math.floor(share * 100)));
      line.setAttribute('aria-valuetext', contestLineLabel(left, share));
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    setOpen(event.clientY <= LABEL_ZONE_PX || document.activeElement === line);
  };
  const onPointerOut = (event: MouseEvent): void => {
    if (!event.relatedTarget && document.activeElement !== line) setOpen(false);
  };
  const onVisible = (): void => {
    if (document.visibilityState !== 'visible') return;
    setTimeout(() => {
      const left = readCountdownSeconds(page);
      if (left !== null) endsAt = Date.now() + left * 1000;
      paintFill();
    }, COUNTDOWN_RESYNC_MS);
  };
  line.addEventListener('focus', () => {
    setOpen(true);
  });
  line.addEventListener('blur', () => {
    setOpen(false);
  });
  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('mouseout', onPointerOut, { passive: true });
  document.addEventListener('visibilitychange', onVisible);
  const fillTimer = setInterval(paintFill, FILL_UPDATE_MS);

  function stop(): void {
    clearInterval(fillTimer);
    clearInterval(labelTimer);
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('mouseout', onPointerOut);
    document.removeEventListener('visibilitychange', onVisible);
    line.remove();
    document.documentElement.style.removeProperty('--oc-contest-line-height');
  }

  paintFill();
  document.body.prepend(line);
  document.documentElement.style.setProperty('--oc-contest-line-height', '2px');
  return {
    setLength(seconds) {
      lengthSeconds = seconds;
      minute = -1;
      paintFill();
      if (open) paintLabel();
    },
    remove: stop,
  };
}

/** A thin line at the top of every page of a contest that runs for the user: the share of its time gone. */
export const contestTimeLine: ContentFeature = {
  name: 'contest-time-line',
  topFrameOnly: true,
  matches: (url) => parseContestPage(url.pathname) !== null,
  async start(url) {
    const page = parseContestPage(url.pathname);
    if (!page) return;
    const settings = await getSettings();
    await whenDocumentReady();
    let showRank = settings.showMyRankInContest;
    let line: ContestLine | null = null;
    const show = async (): Promise<void> => {
      const clock = await runningContestClock(page, (seconds) => line?.setLength(seconds));
      if (clock && !line) line = mountContestLine(page, clock, () => showRank);
    };
    if (settings.contestTimeLine) await show();
    onSettingsChanged((next) => {
      showRank = next.showMyRankInContest;
      if (!next.contestTimeLine) {
        line?.remove();
        line = null;
      } else if (!line) void show();
    });
  },
};
