import { browser } from 'wxt/browser';

import { whenDocumentReady } from '@/core/dom/document-ready';
import { logError } from '@/core/features/error-log';
import { storedKeys } from '@/core/storage/stored-groups';
import { updateStoredValue } from '@/core/storage/stored-value';

import type { RecentVisit } from './recent-visits';
import { currentHandle } from './session';
import { hasAccountChanged } from './signed-in-account';
import { oldTimerKey, STORAGE_KEYS } from './storage-keys';
import { claimVirtualRun } from './virtual-contest';

const OLD_TIMER = /^timer:([^:]+)$/;
interface StoredTimer {
  readonly spent?: number;
  readonly done?: boolean;
}
const timeSpent = ({ spent = 0, done }: StoredTimer): number => (done ? Infinity : spent);

const LOCK = 'overclock-values-without-handle';

/**
 * Gives the timers and recent pages of versions 1 and 2, which name no account, to `handle` for good. The first
 * signed-in account that opens a page gets them, so a person with one account loses nothing. A backup of an old version
 * can bring such timers back at any time, so every page looks.
 */
export async function claimValuesWithoutHandle(handle: string): Promise<void> {
  if (!handle || hasAccountChanged()) return;
  const claim = async (): Promise<void> => {
    await claimTimers(handle);
    await claimRecentVisits(handle);
  };
  const locks = (navigator as { locks?: LockManager | null }).locks;
  await (locks ? locks.request(LOCK, claim) : claim());
}

/** Starts after `watchSignedInAccount`, which knows whether this page still speaks for the signed-in account. */
export async function startClaimingValuesWithoutHandle(): Promise<void> {
  await whenDocumentReady();
  const handle = currentHandle();
  if (!handle || hasAccountChanged()) return;
  claimVirtualRun(handle);
  await claimValuesWithoutHandle(handle).catch((error: unknown) => {
    logError('values-without-handle', error);
  });
}

async function claimTimers(handle: string): Promise<void> {
  const problems = (await storedKeys((key) => OLD_TIMER.test(key))).map((key) => OLD_TIMER.exec(key)?.[1] ?? '');
  if (!problems.length) return;
  const old = await browser.storage.local.get<Record<string, unknown>>(problems.map(oldTimerKey));
  for (const problem of problems) {
    const oldTimer = old[oldTimerKey(problem)] as StoredTimer | undefined;
    if (!oldTimer) continue;
    // The longer one stays, as in an import: a backup can bring an old timer back beside the one of the account.
    await updateStoredValue<StoredTimer>(STORAGE_KEYS.timer(problem, handle), (own) =>
      own && timeSpent(own) >= timeSpent(oldTimer) ? own : oldTimer,
    );
    await browser.storage.local.remove(oldTimerKey(problem));
  }
}

async function claimRecentVisits(handle: string): Promise<void> {
  const key = STORAGE_KEYS.recentVisits;
  const stored = (await browser.storage.local.get<Record<string, RecentVisit[] | undefined>>(key))[key];
  if (!stored?.some((visit) => visit.handle === undefined)) return;
  await updateStoredValue<RecentVisit[]>(key, (recent = []) =>
    recent.map((visit) => (visit.handle === undefined ? { ...visit, handle: handle.toLowerCase() } : visit)),
  );
}
