import { browser } from 'wxt/browser';

import { updateStoredValue } from '@/core/storage/stored-value';

import { getUsersInfo, userInfoBatches } from '../api/queries';
import { STORAGE_KEYS } from '../storage-keys';
import { cardOfUser, loadPeople, PEOPLE_KEPT_MS, type PersonCard } from './people-store';

const DAY_MS = 24 * 60 * 60 * 1000;
const KNOWN_FOR_MS = 7 * DAY_MS;
/** A handle Codeforces does not know is asked for again after a day: it may be a rename in progress. */
const UNKNOWN_FOR_MS = DAY_MS;
/** After a failed request no writer is asked for during a day; the page keeps its letters. */
const PAUSE_MS = DAY_MS;
/** Each unknown handle costs one more request, so a page full of them gives up here. */
const MAX_UNKNOWN_WRITERS = 10;

interface StoredWriter {
  /** `null` for a handle Codeforces does not know. */
  readonly card: PersonCard | null;
  /** When Codeforces answered, in milliseconds; {@link PEOPLE_KEPT_MS} later the writer is deleted. */
  readonly at: number;
}

interface StoredWriters {
  /** No request before this time, in milliseconds. */
  readonly pausedUntil: number;
  /** By lower-case handle. */
  readonly writers: Readonly<Record<string, StoredWriter>>;
}

const withoutExpired = ({ pausedUntil, writers }: StoredWriters = { pausedUntil: 0, writers: {} }): StoredWriters => ({
  pausedUntil,
  writers: Object.fromEntries(Object.entries(writers).filter(([, { at }]) => Date.now() - at < PEOPLE_KEPT_MS)),
});

const isFresh = ({ card, at }: StoredWriter): boolean => Date.now() - at < (card ? KNOWN_FOR_MS : UNKNOWN_FOR_MS);

async function readWriters(): Promise<StoredWriters> {
  const key = STORAGE_KEYS.writerCards;
  return withoutExpired((await browser.storage.local.get<Record<string, StoredWriters | undefined>>(key))[key]);
}

/** Deletes the writers Codeforces was last asked about more than {@link PEOPLE_KEPT_MS} ago. */
export async function deleteExpiredWriterCards(): Promise<void> {
  const kept = await updateStoredValue<StoredWriters>(STORAGE_KEYS.writerCards, withoutExpired);
  if (Object.keys(kept.writers).length === 0 && kept.pausedUntil <= Date.now())
    await browser.storage.local.remove(STORAGE_KEYS.writerCards);
}

/**
 * Names and pictures of `handles` by lower-case handle. `show` gets what is stored at once, and once more when
 * Codeforces answered for the rest: one `user.info` request for all of them, split only when its address would be too
 * long. The people the command palette already keeps for `owner` are not asked for again.
 */
export async function loadWriterCards(
  owner: string,
  handles: readonly string[],
  show: (cards: ReadonlyMap<string, PersonCard>) => void,
): Promise<void> {
  const [{ pausedUntil, writers }, { people }] = await Promise.all([readWriters(), loadPeople(owner)]);
  const cards = new Map<string, PersonCard>();
  const missing: string[] = [];
  for (const handle of handles) {
    const key = handle.toLowerCase();
    const writer = writers[key];
    const card = writer?.card ?? people[key];
    if (card) cards.set(key, card);
    if (!(writer && isFresh(writer)) && !people[key]?.avatar) missing.push(handle);
  }
  if (cards.size > 0) show(cards);
  if (missing.length === 0 || pausedUntil > Date.now()) return;

  const answers: Record<string, StoredWriter> = {};
  let failed = false;
  for (const batch of userInfoBatches(missing)) {
    try {
      const users = await getUsersInfo(batch, MAX_UNKNOWN_WRITERS);
      const at = Date.now();
      for (const handle of batch) answers[handle.toLowerCase()] = { card: null, at };
      for (const user of users) answers[user.handle.toLowerCase()] = { card: cardOfUser(user), at };
    } catch {
      failed = true;
      break;
    }
  }
  await updateStoredValue<StoredWriters>(STORAGE_KEYS.writerCards, (latest) => {
    const kept = withoutExpired(latest);
    return {
      pausedUntil: failed ? Date.now() + PAUSE_MS : kept.pausedUntil,
      writers: { ...kept.writers, ...answers },
    };
  });
  for (const [key, { card }] of Object.entries(answers)) if (card) cards.set(key, card);
  show(cards);
}
