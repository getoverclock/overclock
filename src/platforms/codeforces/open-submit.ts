import { browser } from 'wxt/browser';

import { forEachStoredGroup } from '@/core/storage/stored-groups';

import { draftRecord } from './drafts';
import { STORAGE_KEYS } from './storage-keys';
import type { ProblemProgress } from './submission-summary';

const DAY_MS = 24 * 60 * 60_000;

/**
 * A press of Submit whose answer is not known yet, so the next visit of the box can say what became of it. It holds
 * no code.
 */
export interface OpenSubmit {
  /** `sending`: the request to Codeforces may have left. Before that, nothing has. */
  readonly step: 'preparing' | 'sending';
  /** Time of the press in milliseconds. */
  readonly t: number;
  /** Earliest time that this submission can have, on Codeforces' clock; unset when no answer told that clock. */
  readonly notBefore?: number;
  /** The submission that Codeforces lists since. */
  readonly seen?: string;
}

const lockManager = (): LockManager | undefined => (navigator as { locks?: LockManager }).locks;
const lockName = (record: string): string => `overclock-open-submit:${record}`;

/** What this tab does about one press of Submit. Nothing here waits for storage, so slow storage delays no submit. */
export interface SubmitWatch {
  /** Call it right before the request leaves. */
  readonly sending: (notBefore: number | undefined) => void;
  /** The answer is here, or there will be none: leaving the page loses nothing now. */
  readonly answered: () => void;
  /** Ends the watch. `isKnown`: the person was told what became of the code. */
  readonly end: (isKnown: boolean) => void;
}

/** Watches a submit from the press on: the browser asks before the page goes, and a note stays for the next visit. */
export function watchSubmit(problemKey: string, handle: string): SubmitWatch {
  const record = draftRecord(problemKey, handle);
  const key = STORAGE_KEYS.openSubmit(record);
  const [question, watch] = [new AbortController(), new AbortController()];
  window.addEventListener(
    'beforeunload',
    (event) => {
      event.preventDefault();
    },
    { signal: question.signal },
  );
  // The browser lets go of it when the page goes. Another tab with this problem waits for that and does not take a
  // submit that is on its way for one that was left.
  void lockManager()?.request(
    lockName(record),
    () =>
      new Promise<void>((resolve) => {
        if (watch.signal.aborted) resolve();
        watch.signal.addEventListener('abort', () => {
          resolve();
        });
      }),
  );
  const t = Date.now();
  // Async, because an extension that is gone throws at once, and no submit may end on that.
  const note = async (submit: OpenSubmit): Promise<void> => browser.storage.local.set({ [key]: submit });
  const remove = async (): Promise<void> => browser.storage.local.remove(key);
  const forget = (): void => {
    void remove().catch(() => undefined);
  };
  // A full disk must not keep the person from submitting.
  void note({ step: 'preparing', t }).catch(() => undefined);
  return {
    sending(notBefore) {
      // When it cannot be stored, the older note would say that nothing was sent.
      note({ step: 'sending', t, ...(notBefore !== undefined && { notBefore }) }).catch(forget);
    },
    answered() {
      question.abort();
    },
    end(isKnown) {
      question.abort();
      if (isKnown) forget();
      watch.abort();
    },
  };
}

/** The submit of a problem that the person left before its answer. Waits while another tab still sends it. */
export async function readLeftSubmit(problemKey: string, handle: string): Promise<OpenSubmit | null> {
  const record = draftRecord(problemKey, handle);
  const key = STORAGE_KEYS.openSubmit(record);
  const read = async (): Promise<OpenSubmit | null> =>
    (await browser.storage.local.get<Record<string, OpenSubmit | undefined>>(key))[key] ?? null;
  if (!(await read())) return null;
  const left = await (lockManager()?.request(lockName(record), read) ?? read());
  if (!left) return null;
  // What was not sent is said once. What is not known stays so on the next visit.
  if (left.step === 'preparing' || left.seen || Date.now() - left.t > DAY_MS) await browser.storage.local.remove(key);
  return Date.now() - left.t > DAY_MS ? null : left;
}

/** Deletes the notes older than a day, also of problems that the person never opens again. */
export async function deleteOldOpenSubmits(): Promise<void> {
  const old: string[] = [];
  await forEachStoredGroup(
    (key) => key.startsWith(STORAGE_KEYS.openSubmit('')),
    (values) => {
      for (const [key, submit] of Object.entries(values))
        if (Date.now() - (submit as OpenSubmit).t > DAY_MS) old.push(key);
      return Promise.resolve();
    },
  );
  if (old.length > 0) await browser.storage.local.remove(old);
}

/** Notes that Codeforces lists a submission of the problem that is not older than the submit that was left. */
export async function noteSeenSubmit(progress: ProblemProgress, handle: string): Promise<void> {
  const key = STORAGE_KEYS.openSubmit(draftRecord(progress.key, handle));
  const left = (await browser.storage.local.get<Record<string, OpenSubmit | undefined>>(key))[key];
  if (left?.step !== 'sending' || left.notBefore === undefined || !progress.lastId) return;
  // Codeforces gives whole seconds.
  if (progress.lastAt * 1000 <= left.notBefore - 1000) return;
  await browser.storage.local.set({ [key]: { ...left, seen: String(progress.lastId) } satisfies OpenSubmit });
}
