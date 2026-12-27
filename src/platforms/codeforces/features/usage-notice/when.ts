import { isExtensionGone } from '@/core/features/extension-context';
import { tellUsage, type UsageMessage } from '@/telemetry/messages';

/**
 * When a card about usage data may show. It is never urgent, so it stays away from every page where a person solves a
 * problem, is in a contest or is about to submit.
 */

/** The home page, the problem list and profiles: the only pages that may show a card. Judged from the path alone. */
export const isCardPage = (path: string): boolean =>
  path === '/' || /^\/problemset(\/page\/\d+)?\/?$/.test(path) || /^\/profile\/[^/]+\/?$/.test(path);

/** True while a contest runs for this person, as far as this page and this tab know. */
function isContestRunning(): boolean {
  if (document.querySelector('span.countdown[class*="-finish"]')) return true;
  return Object.entries(sessionStorage).some(([key, value]) => {
    if (!key.startsWith('oc-contest-clock:')) return false;
    return ((JSON.parse(String(value)) as { endsAt?: number } | null)?.endsAt ?? 0) > Date.now();
  });
}

/** No Zen mode, no contest of this person and no practice timer that runs in this page. */
export function isQuietMoment(): boolean {
  return (
    !document.documentElement.hasAttribute('data-oc-zen') &&
    !document.querySelector('.oc-timer.is-running') &&
    !isContestRunning()
  );
}

/** Runs `onSeen` once the page was in front for `ms` in total. The returned function stops the clock. */
export function whenSeenFor(ms: number, onSeen: () => void): () => void {
  let left = ms;
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const update = (): void => {
    if (document.visibilityState === 'visible') {
      since = Date.now();
      timer ??= setTimeout(() => {
        stop();
        onSeen();
      }, left);
    } else if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      left -= Date.now() - since;
    }
  };
  const stop = (): void => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', update);
  };
  document.addEventListener('visibilitychange', update);
  update();
  return stop;
}

/** A card counts as shown after this long in front of the person; a page left sooner was no showing. */
const SEEN_MS = 5000;

/** Stores once that a card was shown: after `SEEN_MS`, or at once when the returned function runs for an answer. */
export function markShownOnce(message: UsageMessage): () => Promise<void> {
  let marked: Promise<void> | undefined;
  const mark = async (): Promise<void> => {
    if (!isExtensionGone()) await tellUsage(message);
  };
  const markOnce = (): Promise<void> => {
    stopClock();
    return (marked ??= mark());
  };
  const stopClock = whenSeenFor(SEEN_MS, () => void markOnce());
  return markOnce;
}
