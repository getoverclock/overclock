import { browser } from 'wxt/browser';

/**
 * The toolbar popup opened as a tab, where a backup is written and read, and where the browser can be asked
 * for the notifications permission. A backup never passes through a Codeforces page: a `blob:` address made there belongs to the site, whose scripts see the download and can fetch it, and a file
 * picked there sits in an input they can read.
 */
export type DataPageAction = 'export' | 'import' | 'notifications';

const QUERIES: Readonly<Record<DataPageAction, string>> = {
  export: '?data=export',
  import: '?data',
  notifications: '?data=notifications',
};
const isAction = (action: unknown): action is DataPageAction =>
  typeof action === 'string' && Object.hasOwn(QUERIES, action);

const OPEN_MESSAGE = 'oc-data-page-open';

/** The address of the data page. With `export` it saves the backup as soon as it opens; `notifications` shows that switch. */
export function dataPageUrl(action: DataPageAction): string {
  return browser.runtime.getURL(`/popup.html${QUERIES[action]}`);
}

/** Asks the background to open the data page next to this Codeforces tab, which cannot open it itself. */
export async function openDataPage(action: DataPageAction): Promise<void> {
  await browser.runtime.sendMessage({ type: OPEN_MESSAGE, action });
}

/** Background side: opens the data page after the tab that asks. */
export function startDataPageOpener(): void {
  browser.runtime.onMessage.addListener((message: { type?: string; action?: string } | null, sender) => {
    if (message?.type !== OPEN_MESSAGE || !sender.tab) return;
    void browser.tabs.create({
      url: dataPageUrl(isAction(message.action) ? message.action : 'import'),
      index: sender.tab.index + 1,
      openerTabId: sender.tab.id,
    });
  });
}
