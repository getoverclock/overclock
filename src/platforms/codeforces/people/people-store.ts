import { browser } from 'wxt/browser';

import { updateStoredValue } from '@/core/storage/stored-value';

import { joinYearOf, realNameOf } from '../api/queries';
import type { User } from '../api/types';
import { STORAGE_KEYS } from '../storage-keys';

/**
 * Why a person is kept: a friend, someone of the user's organization, a profile the user opened, a well-known user, or
 * somebody a palette search showed, so the same search needs no request.
 */
export type PersonSource = 'friend' | 'organization' | 'visited' | 'top' | 'lookup';

export interface PersonCard {
  readonly handle: string;
  /** First and last name joined; empty when the person gave none. */
  readonly name: string;
  /** Current rating; 0 when unrated. */
  readonly rating: number;
  /** The 80 px picture; absent for Codeforces' default picture. */
  readonly avatar?: string;
  /** The year the person joined Codeforces; absent when unknown and in caches of older builds. */
  readonly joinYear?: number;
  /** When these details were read, in milliseconds; absent for a person known by handle or from a list alone. */
  readonly readAt?: number;
}

export interface Person extends PersonCard {
  readonly sources: readonly PersonSource[];
  /** When the user last opened the profile, in milliseconds; 0 when never. */
  readonly visitedAt: number;
}

/** The people cache of one signed-in user, in `storage.local`. */
export interface PeopleDocument {
  /** The signed-in handle, lower case. Another handle starts an empty cache. */
  readonly owner: string;
  /** By lower-case handle. */
  readonly people: Readonly<Record<string, Person>>;
  readonly friendsAt: number;
  /** The friend handles these people hold, so a changed friend list is taken over once. */
  readonly friendsKey: string;
  /** 0 when the user names no organization. */
  readonly organizationId: number;
  readonly organizationAt: number;
  readonly topAt: number;
  /** `friendsAt` of the friends refresh whose pictures are all read; absent in caches of older builds. */
  readonly picturesAt?: number;
}

/** Friend pictures by lower-case handle: the avatar URL they came from and a 64 px WebP data URL. */
export interface PeoplePictures {
  readonly owner: string;
  readonly pictures: Readonly<Record<string, { readonly from: string; readonly data: string }>>;
}

/** Organizations of 10 or more people, as `[id, name, people]`. */
export interface StoredOrganizations {
  readonly at: number;
  readonly organizations: readonly (readonly [id: string, name: string, people: number])[];
}

export const MAX_VISITED_PEOPLE = 2000;
export const MAX_LOOKUP_PEOPLE = 500;
/** The details of a person are not asked for again while they are younger than this. */
export const DETAILS_FRESH_MS = 24 * 60 * 60 * 1000;
/** People data nobody refreshed or visited for this long is deleted. The privacy policy states this lifetime. */
export const PEOPLE_KEPT_MS = 30 * 24 * 60 * 60 * 1000;
const PEOPLE_KEYS = [STORAGE_KEYS.people, STORAGE_KEYS.peoplePictures, STORAGE_KEYS.organizationIndex];
/** The palette's organization search lists organizations with this many people or more, as the Ratings page does (D82). */
export const ORGANIZATION_INDEX_MIN_PEOPLE = 10;

export function emptyPeople(owner: string): PeopleDocument {
  return {
    owner,
    people: {},
    friendsAt: 0,
    friendsKey: '',
    organizationId: 0,
    organizationAt: 0,
    topAt: 0,
  };
}

export function cardOfUser(user: User): PersonCard {
  const avatar = user.avatar && !user.avatar.includes('no-avatar') ? user.avatar : undefined;
  return {
    handle: user.handle,
    name: realNameOf(user),
    rating: user.rating ?? 0,
    ...(avatar ? { avatar } : {}),
  };
}

/** The card the people cache keeps: with the join year, which the college list shows and no other card needs. */
export function cardWithJoinYear(user: User): PersonCard {
  const joinYear = joinYearOf(user);
  return { ...cardOfUser(user), ...(joinYear ? { joinYear } : {}) };
}

export const detailsOf = (user: User, readAt: number): PersonCard => ({ ...cardWithJoinYear(user), readAt });

export const hasFreshDetails = ({ readAt = 0 }: PersonCard, now = Date.now()): boolean =>
  now - readAt < DETAILS_FRESH_MS;

/** The person with a newer card. A card with `readAt` is a whole answer: a picture it lacks is gone. */
export function withCard(known: Person | undefined, card: PersonCard, sources: readonly PersonSource[]): Person {
  const { avatar, ...kept } = known ?? {};
  const keepsPicture = avatar && card.readAt === undefined;
  return {
    ...kept,
    ...(keepsPicture ? { avatar } : {}),
    ...card,
    sources,
    visitedAt: known?.visitedAt ?? 0,
  };
}

function withoutSourceless(people: Record<string, Person>): Record<string, Person> {
  return Object.fromEntries(Object.entries(people).filter(([, person]) => person.sources.length > 0));
}

/**
 * Gives `source` to exactly the people in `cards`, with their newest card, and takes it from everyone else. A person
 * no source keeps any more leaves the cache.
 */
export function withSourceMembers(
  doc: PeopleDocument,
  source: PersonSource,
  cards: readonly PersonCard[],
): PeopleDocument {
  const people: Record<string, Person> = {};
  for (const [key, person] of Object.entries(doc.people)) {
    people[key] = { ...person, sources: person.sources.filter((kept) => kept !== source) };
  }
  for (const card of cards) {
    const key = card.handle.toLowerCase();
    const known = people[key];
    people[key] = withCard(known, card, [...(known?.sources ?? []), source]);
  }
  return { ...doc, people: withoutSourceless(people) };
}

/**
 * Makes exactly `handles` the friends, with what is known of each and no request: a friend of a moment ago is found at
 * once, and somebody who was removed is a friend no more.
 */
export function withFriendHandles(doc: PeopleDocument, handles: readonly string[]): PeopleDocument {
  const cards = handles.map(
    (handle): PersonCard => doc.people[handle.toLowerCase()] ?? { handle, name: '', rating: 0 },
  );
  return withSourceMembers(doc, 'friend', cards);
}

/**
 * Takes the details a search asked for. People nothing else keeps stay as looked up: the newest
 * {@link MAX_LOOKUP_PEOPLE}, for {@link PEOPLE_KEPT_MS} at most.
 */
export function withLookedUp(doc: PeopleDocument, cards: readonly PersonCard[], now = Date.now()): PeopleDocument {
  const people: Record<string, Person> = { ...doc.people };
  for (const card of cards) {
    const key = card.handle.toLowerCase();
    people[key] = withCard(people[key], card, people[key]?.sources ?? ['lookup']);
  }
  Object.entries(people)
    .filter(([, { sources }]) => sources.every((source) => source === 'lookup'))
    .sort(([, a], [, b]) => (b.readAt ?? 0) - (a.readAt ?? 0))
    .forEach(([key, { readAt = 0 }], place) => {
      if (place >= MAX_LOOKUP_PEOPLE || now - readAt >= PEOPLE_KEPT_MS) Reflect.deleteProperty(people, key);
    });
  return { ...doc, people };
}

/** Records a profile visit and keeps the newest {@link MAX_VISITED_PEOPLE} visits. */
export function withVisit(doc: PeopleDocument, card: PersonCard, at: number): PeopleDocument {
  const key = card.handle.toLowerCase();
  const known = doc.people[key];
  const people: Record<string, Person> = {
    ...doc.people,
    [key]: {
      ...withCard(
        known,
        card,
        known?.sources.includes('visited') ? known.sources : [...(known?.sources ?? []), 'visited'],
      ),
      visitedAt: at,
    },
  };
  let visits = 0;
  let oldest: Person | undefined;
  for (const person of Object.values(people)) {
    if (!person.sources.includes('visited')) continue;
    visits++;
    if (!oldest || person.visitedAt < oldest.visitedAt) oldest = person;
  }
  if (visits <= MAX_VISITED_PEOPLE || !oldest) return { ...doc, people };
  people[oldest.handle.toLowerCase()] = { ...oldest, sources: oldest.sources.filter((kept) => kept !== 'visited') };
  return { ...doc, people: withoutSourceless(people) };
}

/** The document without the people of the opt-in reads: the organization and the well-known users. */
function withoutBackgroundPeople(doc: PeopleDocument): PeopleDocument {
  const people = withSourceMembers(withSourceMembers(doc, 'organization', []), 'top', []);
  return { ...people, organizationId: 0, organizationAt: 0, topAt: 0, picturesAt: 0 };
}

let loaded: { owner: string; value: Promise<PeopleDocument> } | null = null;

/** The people cache of `owner`, read once per page; empty for another or no owner. */
export function loadPeople(owner: string): Promise<PeopleDocument> {
  if (loaded?.owner !== owner) {
    loaded = {
      owner,
      value: browser.storage.local
        .get<Record<string, PeopleDocument | undefined>>(STORAGE_KEYS.people)
        .then((stored) => {
          const doc = stored[STORAGE_KEYS.people];
          return doc?.owner === owner ? doc : emptyPeople(owner);
        }),
    };
  }
  return loaded.value;
}

/** Changes the people cache of `owner` under the storage lock; a cache of another handle is replaced. */
export async function updatePeople(
  owner: string,
  change: (doc: PeopleDocument) => PeopleDocument,
): Promise<PeopleDocument> {
  const next = await updateStoredValue<PeopleDocument>(STORAGE_KEYS.people, (stored) =>
    change(stored?.owner === owner ? stored : emptyPeople(owner)),
  );
  loaded = { owner, value: Promise.resolve(next) };
  return next;
}

/** Makes the next {@link loadPeople} read again, after another tab changed the people. */
export function forgetLoadedPeople(): void {
  loaded = null;
}

/** Deletes what the opt-in reads brought. Friends, visited and looked up people stay. */
export async function deleteBackgroundPeople(owner: string): Promise<void> {
  await browser.storage.local.remove([STORAGE_KEYS.peoplePictures, STORAGE_KEYS.organizationIndex]);
  const { organizationAt, topAt } = await loadPeople(owner);
  if (organizationAt || topAt) await updatePeople(owner, withoutBackgroundPeople);
}

/** Deletes the people, their pictures and the organizations. */
export async function deletePeople(): Promise<void> {
  loaded = null;
  await browser.storage.local.remove(PEOPLE_KEYS);
}

/** Deletes the people data when its newest refresh or visit is older than {@link PEOPLE_KEPT_MS}. */
export async function deleteExpiredPeople(): Promise<void> {
  const doc = (await browser.storage.local.get<Record<string, PeopleDocument | undefined>>(STORAGE_KEYS.people))[
    STORAGE_KEYS.people
  ];
  if (!doc) return;
  const visits = Object.values(doc.people).map(({ visitedAt, readAt = 0 }) => Math.max(visitedAt, readAt));
  const lastUse = [doc.friendsAt, doc.organizationAt, doc.topAt, ...visits].reduce((a, b) => Math.max(a, b), 0);
  if (Date.now() - lastUse >= PEOPLE_KEPT_MS) await deletePeople();
}
