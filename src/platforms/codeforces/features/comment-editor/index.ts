import { whenDocumentReady } from '@/core/dom/document-ready';
import type { ContentFeature } from '@/core/features/content-feature';
import { isExtensionGone } from '@/core/features/extension-context';
import { loadTabScript } from '@/platforms/codeforces/tab-scripts';
import { getSettings, onSettingsChanged } from '@/settings/settings';

import type { StopCommentEditors } from './editor-host';

/** A theme of Overclock draws the page. Classic and a paused page keep Codeforces' own form, and load nothing. */
const hasOverclockLook = (): boolean => document.documentElement.hasAttribute('data-oc-ds');

/** Loads the comment editor on pages where a person can write a comment, once somebody may need it. */
function startLoader(): void {
  let stop: StopCommentEditors | null = null;
  let isOn = false;
  let load: Promise<void> | null = null;

  const start = async (): Promise<void> => {
    load ??= Promise.all([loadTabScript('comment-editor'), loadTabScript('comment-answers')]).then(() => undefined);
    await load;
    if (isOn && hasOverclockLook() && !isExtensionGone()) stop ??= window.ocStartCommentEditors?.() ?? null;
  };
  const sync = (): void => {
    if (isOn && hasOverclockLook()) {
      if (!stop) void start();
    } else {
      stop?.();
      stop = null;
    }
  };
  onSettingsChanged((settings) => {
    isOn = settings.commentEditor;
    sync();
  });
  new MutationObserver(sync).observe(document.documentElement, { attributeFilter: ['data-oc-ds'] });
  void getSettings().then(({ commentEditor }) => {
    isOn = commentEditor;
    sync();
  });
}

/** The editor for new comments and replies. The form, its text and its requests stay Codeforces' own (D262). */
export const commentEditor: ContentFeature = {
  name: 'comment-editor',
  topFrameOnly: true,
  matches: ({ pathname }) => /^\/(?:blog\/entry\/\d+|group\/[^/]+\/blog\/entry\/\d+|edu\/)/.test(pathname),
  start: async () => {
    await whenDocumentReady();
    if (document.querySelector('.comment-reply-prototype form.commentReplyForm')) startLoader();
  },
};
