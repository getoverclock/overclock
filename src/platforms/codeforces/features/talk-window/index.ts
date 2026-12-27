import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { isExtensionGone } from '@/core/features/extension-context';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';

import { findTalkForm } from './native-talk';
import type { StopTalkWindow } from './window-host';

/** A theme of Overclock draws the page. Classic and a paused page keep Codeforces' own form, and load nothing. */
const hasOverclockLook = (): boolean => document.documentElement.hasAttribute('data-oc-ds');

/**
 * The message window around Codeforces' form for a private message: "Reply" in Talks opens `/usertalk?talk=<id>` and
 * "Send message" on a profile opens `/usertalk?other=<handle>`, and the page opens its form in a popup. The form, its editor and its request stay Codeforces'
 * own (D272).
 */
export const talkWindow: ContentFeature = {
  name: 'talk-window',
  topFrameOnly: true,
  matches: ({ pathname }) => /^\/usertalk(?:s?\/?$|\/)/.test(pathname),
  start: async () => {
    await whenDocumentReady();
    let stop: StopTalkWindow | null = null;
    let load: Promise<void> | null = null;
    const sync = (): void => {
      if (!hasOverclockLook()) {
        stop?.();
        stop = null;
        return;
      }
      if (stop || load || !findTalkForm()) return;
      load = loadTabScript('talk-window').then(() => {
        load = null;
        if (hasOverclockLook() && !isExtensionGone()) stop ??= window.ocStartTalkWindow?.(isExtensionGone) ?? null;
      });
    };
    new MutationObserver(sync).observe(document.documentElement, { attributeFilter: ['data-oc-ds'] });
    const opened = new MutationObserver(() => {
      sync();
      if (stop) opened.disconnect();
    });
    opened.observe(document.body, { childList: true, subtree: true });
    sync();
  },
};
