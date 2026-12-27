import { browser } from 'wxt/browser';

import { isExtensionGone } from '@/core/features/extension-context';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

/** True once the user has left Zen with Z or a Zen button, so they know the way out. */
export async function hasLeftZen(): Promise<boolean> {
  const stored = await browser.storage.local.get<Record<string, boolean | undefined>>(STORAGE_KEYS.leftZen);
  return stored[STORAGE_KEYS.leftZen] === true;
}

export async function rememberLeftZen(): Promise<void> {
  if (isExtensionGone()) return;
  await browser.storage.local.set({ [STORAGE_KEYS.leftZen]: true });
}
