import { browser } from 'wxt/browser';

import { NOTICES_FILE } from './notices-file';

const OPEN_MESSAGE = 'oc-notices-open';

/** Asks the background to open the notices next to this Codeforces tab, which cannot open a file of the package. */
export async function openNotices(): Promise<void> {
  await browser.runtime.sendMessage({ type: OPEN_MESSAGE });
}

/** Background side: opens the notices after the tab that asks. */
export function startNoticesOpener(): void {
  browser.runtime.onMessage.addListener((message: { type?: string } | null, sender) => {
    if (message?.type !== OPEN_MESSAGE || !sender.tab) return;
    void browser.tabs.create({
      url: new URL(NOTICES_FILE, browser.runtime.getURL('/')).href,
      index: sender.tab.index + 1,
      openerTabId: sender.tab.id,
    });
  });
}
