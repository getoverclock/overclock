import { isAnyContestRunning } from '@/platforms/codeforces/contest-clock';
import { readLiveState } from '@/platforms/codeforces/live-submissions';
import { editingSurfaceOf, isKeyboardOverlayOpen, isTypingField } from '@/platforms/codeforces/shortcut-keys';

/** Pages where a person solves, submits, waits for a verdict, writes or signs in. */
const BUSY_PATH =
  /\/problem\/|\/problems\/?$|\/submit|\/submission|\/status|\/my\/?$|\/hacks|\/room|\/countdown|\/virtual|\/register|\/enter|\/customtest|\/usertalk|\/settings|\/entry\/(new|\d+\/edit)|\/(new|edit)\/?$/i;

export const isBusyPath = (path: string): boolean => BUSY_PATH.test(path);

/** Text that a person wrote on this page and has not sent. */
const hasUnsentText = (): boolean =>
  [...document.querySelectorAll('textarea')].some(
    (field) => !field.readOnly && field.value !== field.defaultValue && field.checkVisibility(),
  );

/** What this page alone can tell, without reading any storage. */
export function isPageCalm(): boolean {
  const focused = document.activeElement;
  return (
    document.visibilityState === 'visible' &&
    !isBusyPath(location.pathname) &&
    !location.hash.startsWith('#oc-') &&
    !document.documentElement.hasAttribute('data-oc-zen') &&
    !document.querySelector('.oc-timer.is-running') &&
    !isTypingField(focused) &&
    !editingSurfaceOf(focused) &&
    !hasUnsentText() &&
    !isKeyboardOverlayOpen()
  );
}

/** True when nothing asks for the person's attention: this page, a verdict on its way, or a round that runs. */
export async function isCalmMoment(): Promise<boolean> {
  if (!isPageCalm()) return false;
  const { subs } = await readLiveState();
  if (Object.values(subs).some((submission) => !submission.doneAt)) return false;
  return !(await isAnyContestRunning());
}
