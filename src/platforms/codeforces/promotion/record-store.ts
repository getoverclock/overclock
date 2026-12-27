import { browser } from 'wxt/browser';

import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import type { RankRecord } from './rank-record';

/** The record is in `storage.sync`, so a rank that one computer celebrated is not celebrated on the next one. */
export async function readRankRecord(handle: string): Promise<RankRecord | null> {
  const key = STORAGE_KEYS.rankRecord(handle);
  return (await browser.storage.sync.get<Record<string, RankRecord | undefined>>(key))[key] ?? null;
}

/**
 * Reads, changes and writes the record while no other tab does. `change` gives null to leave it as it is. Returns true
 * when it was written.
 */
export function changeRankRecord(
  handle: string,
  change: (stored: RankRecord | null) => RankRecord | null,
): Promise<boolean> {
  return navigator.locks.request(`overclock-rank-record:${handle.toLowerCase()}`, async () => {
    const next = change(await readRankRecord(handle));
    if (next) await browser.storage.sync.set({ [STORAGE_KEYS.rankRecord(handle)]: next });
    return next !== null;
  });
}
