import { updateStoredValue } from '@/core/storage/stored-value';

import { currentHandle } from './session';
import { STORAGE_KEYS } from './storage-keys';

/** A page the user opened, shown in the command palette's recent list. */
export interface RecentVisit {
  readonly href: string;
  readonly title: string;
  readonly key?: string;
  readonly rating?: number;
  /** Who opened it, lower case; empty when signed out. Absent in a list of version 1 or 2 until an account takes it. */
  readonly handle?: string;
  /** Visit time in milliseconds. */
  readonly t: number;
}

/** An entry that names no account yet counts for whoever looks. */
export const isVisitOf = (visit: RecentVisit, handle: string): boolean =>
  (visit.handle ?? handle).toLowerCase() === handle.toLowerCase();

const MAX_RECENT_VISITS = 20;

/** Records a visit of the signed-in account, keeping the newest 20 and one entry per page and account. */
export async function recordVisit(visit: Omit<RecentVisit, 't' | 'handle'>): Promise<void> {
  const handle = currentHandle().toLowerCase();
  const isSame = (item: RecentVisit): boolean => item.href === visit.href && isVisitOf(item, handle);
  await updateStoredValue<RecentVisit[]>(STORAGE_KEYS.recentVisits, (recent = []) =>
    [{ ...visit, handle, t: Date.now() }, ...recent.filter((item) => !isSame(item))].slice(0, MAX_RECENT_VISITS),
  );
}
