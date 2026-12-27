import { logError } from '@/core/features/error-log';
import { currentHandle } from '@/platforms/codeforces/session';

import { findTalkForm, readNativeTalk } from './native-talk';
import { TalkFace } from './talk-face';

/** Ends the message window of this tab and gives the form back to Codeforces. */
export type StopTalkWindow = () => void;

declare global {
  interface Window {
    /** Set by the message window script. */
    ocStartTalkWindow?: typeof startTalkWindow;
  }
}

/**
 * Puts the message window on the form for a private message when Codeforces opens it. An error anywhere in it removes
 * it, and Codeforces' own form is there again with the text. The caller answers `isExtensionGone`, because the module that
 * knows it can store texts, and nothing here may import such code.
 */
export function startTalkWindow(isExtensionGone: () => boolean): StopTalkWindow {
  const leftAlone = new WeakSet<HTMLFormElement>();
  let face: TalkFace | null = null;

  const giveBack = (error: unknown): void => {
    logError('talk-window', error);
    const broken = face;
    face = null;
    if (!broken) return;
    leftAlone.add(broken.native.form);
    try {
      broken.remove();
    } catch (failure) {
      logError('talk-window', failure);
    }
  };
  const guard = (work: () => void): void => {
    try {
      work();
    } catch (error) {
      giveBack(error);
    }
  };
  const sync = (): void => {
    if (face?.native.form.isConnected) return;
    guard(() => {
      face?.remove();
    });
    face = null;
    const form = findTalkForm();
    const native = form && !leftAlone.has(form) ? readNativeTalk(form) : null;
    if (!native) return;
    try {
      face = new TalkFace(native, { handle: currentHandle(), guard, isExtensionGone });
    } catch (error) {
      leftAlone.add(native.form);
      giveBack(error);
      return;
    }
    guard(() => face?.focus());
  };

  const changes = new MutationObserver(sync);
  changes.observe(document.body, { childList: true, subtree: true });
  const looks = new MutationObserver(() => {
    guard(() => face?.paint());
  });
  looks.observe(document.documentElement, { attributeFilter: ['data-oc-ds', 'data-oc-theme', 'data-oc-mode'] });
  sync();
  return () => {
    changes.disconnect();
    looks.disconnect();
    guard(() => face?.remove());
    face = null;
  };
}
