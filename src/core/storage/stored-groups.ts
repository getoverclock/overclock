import { browser } from 'wxt/browser';

/** Few enough that the largest entries, about 3 MB for the problem set, are not all in memory at once. */
const GROUP_SIZE = 25;

/** The `storage.local` keys that `isWanted` takes. Chrome before 130 cannot list keys, so there the area is read. */
export async function storedKeys(isWanted: (key: string) => boolean): Promise<string[]> {
  const listed = 'getKeys' in browser.storage.local ? await browser.storage.local.getKeys() : null;
  const keys = listed ?? Object.keys(await browser.storage.local.get(null));
  return keys.filter(isWanted);
}

/**
 * Hands the stored values whose keys `isWanted` takes to `use`, a small group at a time, so that the service worker
 * never holds the whole area, and a page that reads its storage meanwhile waits for one group at most.
 */
export async function forEachStoredGroup(
  isWanted: (key: string) => boolean,
  use: (values: Record<string, unknown>) => Promise<void>,
): Promise<void> {
  const keys = await storedKeys(isWanted);
  for (let i = 0; i < keys.length; i += GROUP_SIZE)
    await use(await browser.storage.local.get<Record<string, unknown>>(keys.slice(i, i + GROUP_SIZE)));
}
