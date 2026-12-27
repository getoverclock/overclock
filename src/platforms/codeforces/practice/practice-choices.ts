/** What the user decided about a problem left open: to retry it on a day, or to hear no more of it for now. */
import { browser } from 'wxt/browser';

import { updateStoredValue } from '@/core/storage/stored-value';

import { STORAGE_KEYS } from '../storage-keys';

export interface PracticeChoice {
  /** When the user chose, in milliseconds. */
  readonly at: number;
  /** A local day as `YYYY-MM-DD`. Without it the choice is Skip. */
  readonly retryOn?: string;
}

export type PracticeChoices = Readonly<Record<string, PracticeChoice>>;

/** The privacy texts state this lifetime. */
const CHOICES_KEPT_MS = 90 * 24 * 60 * 60_000;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isPracticeChoice(value: unknown): value is PracticeChoice {
  if (typeof value !== 'object' || value === null) return false;
  const { at, retryOn } = value as Partial<Record<keyof PracticeChoice, unknown>>;
  return Number.isFinite(at) && (retryOn === undefined || (typeof retryOn === 'string' && DAY.test(retryOn)));
}

export async function readPracticeChoices(): Promise<PracticeChoices> {
  const stored = await browser.storage.local.get<Record<string, PracticeChoices | undefined>>(
    STORAGE_KEYS.practiceChoices,
  );
  return stored[STORAGE_KEYS.practiceChoices] ?? {};
}

/** Stores the choice for one problem, or takes it back when `choice` is null. */
export async function storePracticeChoice(key: string, choice: PracticeChoice | null): Promise<void> {
  await updateStoredValue<PracticeChoices>(STORAGE_KEYS.practiceChoices, (choices = {}) =>
    Object.fromEntries(
      Object.entries({ ...choices, [key]: choice }).filter(
        (entry): entry is [string, PracticeChoice] => entry[1] !== null,
      ),
    ),
  );
}

/** Deletes choices older than 90 days. */
export async function deleteOldPracticeChoices(): Promise<void> {
  const oldest = Date.now() - CHOICES_KEPT_MS;
  const isOld = ({ at }: PracticeChoice): boolean => at <= oldest;
  if (!Object.values(await readPracticeChoices()).some(isOld)) return;
  await updateStoredValue<PracticeChoices>(STORAGE_KEYS.practiceChoices, (choices = {}) =>
    Object.fromEntries(Object.entries(choices).filter(([, choice]) => !isOld(choice))),
  );
}
