import { browser } from 'wxt/browser';

import { isExtensionGone } from '@/core/features/extension-context';

type StorageListener = Parameters<typeof browser.storage.onChanged.addListener>[0];

/**
 * Calls `listener` for each change of the extension's storage. Returns how to stop. After an update of Overclock an open
 * page has no `browser.storage`: nothing changes there any more, and touching it would throw in the middle of what opens
 * or closes a view.
 */
export function onStorageChanged(listener: StorageListener): () => void {
  if (isExtensionGone()) return () => undefined;
  browser.storage.onChanged.addListener(listener);
  return () => {
    if (!isExtensionGone()) browser.storage.onChanged.removeListener(listener);
  };
}
