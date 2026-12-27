/**
 * Texts of comments and replies that were written and not posted. They stay in this browser for 30 days, are never
 * synced, exported, counted or sent, and never come from talks. Each text has a record of its own, written in one step,
 * so tabs that save or close at the same moment cannot lose each other's text.
 */
import { browser } from 'wxt/browser';

import { isExtensionGone } from '@/core/features/extension-context';
import { keepForReload, storeAllKeptForReload, takeAllKeptForReload } from '@/core/features/reload-text';

import { MAX_SENT_PRINTS } from './sent-print';
import { STORAGE_KEYS } from './storage-keys';

export interface KeptComment {
  /** `<page>#<place>`, see {@link keptCommentId}. */
  readonly id: string;
  readonly page: string;
  /** `new`, or the id of the comment it answers. */
  readonly place: string;
  readonly label: string;
  readonly text: string;
  readonly locale: string;
  /** When the text was saved, in milliseconds. */
  readonly at: number;
  /** The visit of the page that wrote it. Each visit has records of its own, so no tab writes over the text of another. */
  readonly tab: string;
  /** Who wrote it. A text of an older build has none until the first account reads it. */
  readonly handle?: string;
  /**
   * The text was sent and no answer is known. It holds what the person had at the place before the press: the numbers
   * of the comments, or the version of the edited one.
   */
  readonly sent?: readonly string[];
  /** The prints of the texts that were sent and have no known end. `text` may be a later one, which nobody sent. */
  readonly sentPrints?: readonly string[];
}

export interface KeptComments {
  /** The text that waits in each place, by its id: the newest one, or the one of the asking tab. */
  readonly current: Readonly<Record<string, KeptComment>>;
  /** The other texts, newest first: set aside, replaced, or written in another tab for the same place. */
  readonly older: readonly KeptComment[];
}

/** The privacy texts state this lifetime. */
export const KEPT_COMMENTS_MS = 30 * 24 * 60 * 60_000;
export const MAX_KEPT_COMMENT_LENGTH = 200_000;
export const MAX_OLDER_COMMENTS = 20;
/** A stored text longer than this is worth a copy when most of it disappears at once. */
const SHORT_TEXT_LENGTH = 30;

const CURRENT_PREFIX = STORAGE_KEYS.keptComment('', '').slice(0, -1);
const OLDER_PREFIX = STORAGE_KEYS.olderComment('');
/** The last text this script stored under each key. A save that started earlier must not end after it. */
const lastStored = new Map<string, KeptComment>();

const keyOf = ({ tab, id }: Pick<KeptComment, 'tab' | 'id'>): string => STORAGE_KEYS.keptComment(tab, id);

export const keptCommentId = (page: string, place: string): string => `${page}#${place}`;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isTexts = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');

const isBlank = ({ text }: KeptComment): boolean => text.trim() === '';

function isKeptComment(value: unknown): value is KeptComment {
  if (!isObject(value)) return false;
  const { id, page, place, label, text, locale, at, tab, handle, sent, sentPrints } = value;
  return (
    typeof page === 'string' &&
    typeof place === 'string' &&
    id === keptCommentId(page, place) &&
    typeof label === 'string' &&
    typeof text === 'string' &&
    text.length <= MAX_KEPT_COMMENT_LENGTH &&
    typeof locale === 'string' &&
    Number.isFinite(at) &&
    typeof tab === 'string' &&
    (handle === undefined || typeof handle === 'string') &&
    (sent === undefined || isTexts(sent)) &&
    (sentPrints === undefined || (isTexts(sentPrints) && sentPrints.length <= MAX_SENT_PRINTS))
  );
}

/** The comment when it can be used now, or null. A time ahead of the clock counts as now, or it would never end. */
function usableComment(value: unknown, now: number): KeptComment | null {
  if (!isKeptComment(value) || value.at <= now - KEPT_COMMENTS_MS) return null;
  return value.at > now ? { ...value, at: now } : value;
}

interface StoredText {
  readonly key: string;
  readonly comment: KeptComment;
}

const isOlderKey = (key: string): boolean => key.startsWith(OLDER_PREFIX);
const isTextKey = (key: string): boolean => key.startsWith(CURRENT_PREFIX) || isOlderKey(key);

/** Every stored record of this file, also those that no longer count. */
async function readRecords(): Promise<Record<string, unknown>> {
  // Chrome before 130 cannot list keys, so there the whole area is read.
  const keys = 'getKeys' in browser.storage.local ? (await browser.storage.local.getKeys()).filter(isTextKey) : null;
  if (keys?.length === 0) return {};
  const stored = await browser.storage.local.get(keys);
  return Object.fromEntries(Object.entries(stored).filter(([key]) => isTextKey(key)));
}

/** The texts to show, newest first. A text that a newer one of its place holds already is not among them. */
function arrange(
  records: Readonly<Record<string, unknown>>,
  tab?: string,
): { current: Map<string, StoredText>; older: StoredText[] } {
  const now = Date.now();
  const texts = Object.entries(records)
    .flatMap(([key, value]) => {
      const comment = usableComment(value, now);
      return comment && !isBlank(comment) ? [{ key, comment }] : [];
    })
    .toSorted((a, b) => Number(b.comment.tab === tab) - Number(a.comment.tab === tab) || b.comment.at - a.comment.at);
  const current = new Map<string, StoredText>();
  for (const text of texts) {
    if (!isOlderKey(text.key) && !current.has(text.comment.id)) current.set(text.comment.id, text);
  }
  const shown = [...current.values()];
  const older: StoredText[] = [];
  for (const text of texts.toSorted((a, b) => b.comment.at - a.comment.at)) {
    const { comment } = text;
    const isShown = shown.some(
      ({ comment: other }) =>
        other.text === comment.text || (other.id === comment.id && other.text.includes(comment.text)),
    );
    if (isShown) continue;
    shown.push(text);
    older.push(text);
  }
  return { current, older };
}

const ownerOf = (value: unknown): string | undefined =>
  isObject(value) && typeof value.handle === 'string' ? value.handle : undefined;

const ofOwner = (
  records: Readonly<Record<string, unknown>>,
  isWanted: (handle: string | undefined) => boolean,
): Record<string, unknown> =>
  Object.fromEntries(Object.entries(records).filter(([, value]) => isWanted(ownerOf(value))));

/** The texts of `handle`. Those of an older build, which name nobody, become the ones of the first account that asks. */
async function readRecordsOf(handle: string): Promise<Record<string, unknown>> {
  const records = ofOwner(await readRecords(), (owner) => owner === undefined || owner === handle);
  if (!handle) return records;
  const unnamed = Object.entries(records).filter(([, value]) => isKeptComment(value) && value.handle === undefined);
  const named = Object.fromEntries(unnamed.map(([key, value]) => [key, { ...(value as KeptComment), handle }]));
  if (unnamed.length > 0) await browser.storage.local.set(named);
  return { ...records, ...named };
}

/** A draft stands in no place, so what is known about a press there ends with it. */
const asOlder = (comment: KeptComment): Record<string, KeptComment> => ({
  [STORAGE_KEYS.olderComment(crypto.randomUUID())]: { ...comment, sent: undefined, sentPrints: undefined },
});

/** `stored`, when `text` keeps so little of it that words would be lost. */
const lostBy = (text: string, stored: KeptComment | null): Record<string, KeptComment> =>
  stored && stored.text.length > SHORT_TEXT_LENGTH && text.length < stored.text.length / 2 ? asOlder(stored) : {};

/** Removes what no list shows: ended, broken and doubled records, and the oldest texts over the limit. */
async function removeHidden(neverRemove: ReadonlySet<string> = new Set()): Promise<void> {
  const records = await readRecords();
  const shown = new Set<string>();
  // Each account has its own lists, so the texts of one never push out those of another.
  for (const handle of new Set(Object.values(records).map(ownerOf))) {
    const { current, older } = arrange(ofOwner(records, (owner) => owner === handle));
    const spared = older.filter(({ key }) => neverRemove.has(key));
    const others = older.filter(({ key }) => !neverRemove.has(key)).slice(0, MAX_OLDER_COMMENTS - spared.length);
    for (const { key } of [...current.values(), ...spared, ...others]) shown.add(key);
  }
  const hidden = Object.keys(records).filter((key) => !shown.has(key));
  if (hidden.length > 0) await browser.storage.local.remove(hidden);
}

async function wasStored(comment: KeptComment, store: () => Promise<void>): Promise<boolean> {
  if (!isKeptComment(comment)) return false;
  try {
    await store();
    keepForReload('comment', comment.id, '');
    return true;
  } catch (error) {
    console.error('[Overclock] keeping a comment failed', error);
    keepCommentForReload(comment);
    return false;
  }
}

/** Keeps a text for the next load of this tab when the extension cannot store it, as after an update. */
export function keepCommentForReload(comment: KeptComment): void {
  keepForReload('comment', comment.id, isBlank(comment) ? '' : JSON.stringify(comment));
}

/** Stores what {@link keepCommentForReload} kept, except over a newer text of the same visit. */
async function storeKeptForReload(): Promise<void> {
  await storeAllKeptForReload('comment', async (text) => {
    const comment = usableComment(JSON.parse(text), Date.now());
    if (!comment) return;
    const key = keyOf(comment);
    const stored = usableComment((await browser.storage.local.get<Record<string, unknown>>(key))[key], Date.now());
    if (!stored || stored.at <= comment.at) await keepComment(comment);
  });
}

/**
 * The kept texts of the last 30 days, of `handle` alone or, without one, of every account. In a place with several, the
 * one that `tab` wrote is the current one.
 */
export async function readKeptComments(tab?: string, handle?: string): Promise<KeptComments> {
  await storeKeptForReload();
  const { current, older } = arrange(await (handle === undefined ? readRecords() : readRecordsOf(handle)), tab);
  return {
    current: Object.fromEntries([...current].map(([id, { comment }]) => [id, comment])),
    older: older.slice(0, MAX_OLDER_COMMENTS).map(({ comment }) => comment),
  };
}

/**
 * Keeps the text of one place; an empty text removes it. `continued` is the text of an earlier visit that this one
 * goes on with, and whose record this one replaces. Resolves to whether it is stored.
 */
export function keepComment(comment: KeptComment, continued?: KeptComment): Promise<boolean> {
  const key = keyOf(comment);
  const continuedKey = continued && continued.tab !== comment.tab ? keyOf(continued) : null;
  return wasStored(comment, async () => {
    const stored = await browser.storage.local.get<Record<string, unknown>>(continuedKey ? [key, continuedKey] : [key]);
    if ((lastStored.get(key)?.at ?? 0) > comment.at) return;
    lastStored.set(key, comment);
    const now = Date.now();
    const from = continuedKey ? usableComment(stored[continuedKey], now) : null;
    const lost = lostBy(comment.text, usableComment(stored[key], now) ?? from);
    await browser.storage.local.set({ ...lost, [key]: comment });
    // The other tab may still be open and have written on; then its record is its own again.
    const replaced = continuedKey && from?.text === continued?.text ? [continuedKey] : [];
    const empty = isBlank(comment) && lastStored.get(key) === comment ? [key] : [];
    if (replaced.length + empty.length > 0) await browser.storage.local.remove([...replaced, ...empty]);
  });
}

/** Puts one text into the Drafts list and leaves its place alone. The write starts at once, also while a page goes away. */
export function copyToDrafts(comment: KeptComment): Promise<boolean> {
  return wasStored(comment, () => browser.storage.local.set(asOlder(comment)));
}

/** Moves every text of one place to the older ones, the Drafts list. Resolves to whether they are stored. */
export function setAside(comment: KeptComment): Promise<boolean> {
  return wasStored(comment, async () => {
    const records = await readRecords();
    const ofPlace = Object.entries(records).filter(
      ([key, value]) =>
        !isOlderKey(key) && (value as KeptComment | null)?.id === comment.id && ownerOf(value) === comment.handle,
    );
    const now = Date.now();
    const texts = new Map([[comment.text, comment]]);
    for (const [, value] of ofPlace) {
      const stored = usableComment(value, now);
      if (stored && !texts.has(stored.text)) texts.set(stored.text, stored);
    }
    const added: Record<string, KeptComment> = {};
    for (const text of texts.values()) if (!isBlank(text)) Object.assign(added, asOlder(text));
    await browser.storage.local.set(added);
    await browser.storage.local.remove(ofPlace.map(([key]) => key));
    await removeHidden(new Set(Object.keys(added)));
  });
}

/** Forgets the text that `tab` wrote in one place after it was posted, and the texts it holds. */
export async function dropKeptComment(id: string, tab: string): Promise<void> {
  keepForReload('comment', id, '');
  const own = keyOf({ id, tab });
  const records = await readRecords();
  const posted = usableComment(records[own], Date.now())?.text ?? '';
  const isHeld = ([key, value]: [string, unknown]): boolean =>
    isKeptComment(value) &&
    value.id === id &&
    (key === own || (posted.includes(value.text) && value.handle === ownerOf(records[own])));
  const keys = Object.entries(records)
    .filter(isHeld)
    .map(([key]) => key);
  if (keys.length > 0) await browser.storage.local.remove(keys);
}

/** Keeps the text while its page goes away: one write that starts at once, because nothing after a wait is sure to run. */
export async function keepWhileLeaving(comment: KeptComment): Promise<boolean> {
  if (!isKeptComment(comment)) return false;
  // A write without the extension may fail only after the page is gone.
  if (isExtensionGone()) {
    keepCommentForReload(comment);
    return false;
  }
  const key = keyOf(comment);
  const lost = lostBy(comment.text, lastStored.get(key) ?? null);
  lastStored.set(key, comment);
  try {
    await browser.storage.local.set({ ...lost, [key]: comment });
    return true;
  } catch {
    keepCommentForReload(comment);
    return false;
  }
}

export async function deleteKeptComments(): Promise<void> {
  takeAllKeptForReload('comment');
  lastStored.clear();
  const keys = Object.keys(await readRecords());
  if (keys.length > 0) await browser.storage.local.remove(keys);
}

/** Deletes the texts older than 30 days. */
export async function deleteExpiredKeptComments(): Promise<void> {
  await removeHidden();
}
