import { browser } from 'wxt/browser';

import { updateStoredValue } from '@/core/storage/stored-value';

import { STORAGE_KEYS } from './storage-keys';

/** A failing test the user kept from a judged submission. It runs with the samples on the problem page. */
export interface KeptTest {
  readonly input: string;
  readonly answer: string;
  /** Id of the submission the test came from. */
  readonly from: string | number;
  /** Test number in that submission. */
  readonly test: number;
  /** Time it was kept, in milliseconds. */
  readonly at: number;
}

/** Reads the kept tests of a problem. */
export async function readKeptTests(problemKey: string): Promise<KeptTest[]> {
  const storageKey = STORAGE_KEYS.keptTests(problemKey);
  const stored = await browser.storage.local.get<Record<string, KeptTest[] | undefined>>(storageKey);
  return stored[storageKey] ?? [];
}

/** Changes the kept tests of a problem under the storage lock, so two tabs that change them at once keep both changes. */
export function updateKeptTests(
  problemKey: string,
  change: (tests: readonly KeptTest[]) => readonly KeptTest[],
): Promise<readonly KeptTest[]> {
  return updateStoredValue<readonly KeptTest[]>(STORAGE_KEYS.keptTests(problemKey), (tests = []) => change(tests));
}
