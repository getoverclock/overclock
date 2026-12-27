import { browser } from 'wxt/browser';

/**
 * Reads `key` from `storage.local`, passes it to `change` and writes back what `change` returns, all inside a Web Lock
 * named by the key. Web Locks are per origin, so only tabs on one host (codeforces.com, or one mirror such as
 * m1.codeforces.com) take turns; two tabs on different hosts can still overwrite each other. This is the only way to
 * read, change and write a `storage.local` key that tabs share.
 */
export async function updateStoredValue<T>(key: string, change: (stored: T | undefined) => T): Promise<T> {
  const readChangeWrite = async (): Promise<T> => {
    const next = change((await browser.storage.local.get<Record<string, T | undefined>>(key))[key]);
    await browser.storage.local.set({ [key]: next });
    return next;
  };
  const locks = (navigator as { locks?: LockManager | null }).locks;
  return locks ? locks.request(`overclock-storage:${key}`, readChangeWrite) : readChangeWrite();
}
