import { browser } from 'wxt/browser';

import { currentHandle } from './session';
import { STORAGE_KEYS } from './storage-keys';
import { showToast } from './ui/toast-stack';

/** Later than this the person has moved on, and the message would only puzzle. */
const TELL_WITHIN_MS = 5 * 60_000;

/** A click on the Save button whose request never left, because the person left the page first. */
export interface UnsentFavourite {
  /** The problem's page. */
  readonly href: string;
  readonly name: string;
  /** True for a save, false for a removal. */
  readonly save: boolean;
  readonly at: number;
  /** Whose favourite it is. Absent in a value of version 1 or 2, which the next page tells to its person. */
  readonly handle?: string;
}

/**
 * Tells about a favourite that the last page could not send, once, with a link back. It never sends the request
 * itself: only a click on the Save button may change the account.
 */
export async function tellUnsentFavourite(): Promise<void> {
  const key = STORAGE_KEYS.unsentFavourite;
  const unsent = (await browser.storage.local.get<Record<string, UnsentFavourite | undefined>>(key))[key];
  if (!unsent) return;
  await browser.storage.local.remove(key);
  const handle = currentHandle();
  const isOwn = (unsent.handle ?? handle).toLowerCase() === handle.toLowerCase();
  if (!isOwn || Date.now() - unsent.at > TELL_WITHIN_MS) return;
  showToast({
    title: unsent.save ? 'Not saved to favourites' : 'Not removed from favourites',
    text: `You left ${unsent.name} before Codeforces answered.`,
    failed: true,
    action: { label: 'Open', href: unsent.href },
  });
}
