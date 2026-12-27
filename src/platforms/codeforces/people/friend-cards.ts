import type { CallOptions } from '../api/client';
import { getUsersInfo, peekUserInfo, realNameOf, storeFriendCards, userInfoBatches } from '../api/queries';
import type { User } from '../api/types';
import { loadInstitutions } from '../ratings/institution-data';
import { mergeOrganizations } from '../ratings/organizations';
import { type OwnOrganizationWord, ownOrganizationWord } from '../ratings/own-organization';

/** The Friends page asks Codeforces again after this long. */
export const FRIEND_CARDS_FRESH_MS = 6 * 60 * 60 * 1000;
/** Each renamed or deleted friend costs one more request, so a list full of them gives up here. */
const MAX_UNKNOWN_FRIENDS = 10;
/** Friends added since the last answer: their stored profiles are read one by one, so only a few. */
const MAX_NEW_FRIENDS = 20;

/** An institute as the Friends page groups by it: every spelling of one institute has the same id. */
export interface FriendInstitute {
  readonly id: string;
  readonly name: string;
  /** A file under `public/institutions/logos/`, or null. */
  readonly logo: string | null;
  /** Its short name and the spelling the person typed, for Find. */
  readonly otherNames: string;
  /** What the person calls it, "company"; missing in cards stored before this was read. */
  readonly word?: OwnOrganizationWord;
}

/** What the Friends page shows of a person beside the handle. Stored in the cache, so the field names stay. */
export interface FriendCard {
  /** First and last name joined; empty when the person gave none. */
  readonly name: string;
  /** 0 when unrated. */
  readonly rating: number;
  readonly institute: FriendInstitute | null;
  /** The country as Codeforces names it; empty when the person gave none. */
  readonly country: string;
  /** Address of the picture; empty for Codeforces' default picture. */
  readonly picture: string;
  /** Last visit to Codeforces, in seconds; 0 when unknown. */
  readonly seenAt: number;
}

/** Cards by lower-case handle, the signed-in person's own among them. */
export type FriendCards = Readonly<Record<string, FriendCard>>;

/** Turns `user.info` answers into cards, with every spelling of one institute under one id. */
export async function friendCardsOf(users: readonly User[]): Promise<FriendCards> {
  const counts = new Map<string, number>();
  for (const { organization } of users) {
    const name = organization?.trim();
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const options = [...counts].map(([name, count]) => ({ value: name, name, count }));
  const dataset = options.length > 0 ? await loadInstitutions() : null;
  const instituteOf = new Map<string, FriendInstitute>();
  for (const { id, name, fullName, institution, variants } of mergeOrganizations(options, dataset))
    for (const variant of variants)
      instituteOf.set(variant.name, {
        id,
        name: fullName ?? name,
        logo: institution?.logo ?? null,
        otherNames: `${name} ${variant.name}`,
        word: ownOrganizationWord(variant.name, institution, dataset?.groups ?? []),
      });
  return Object.fromEntries(
    users.map((user) => [
      user.handle.toLowerCase(),
      {
        name: realNameOf(user),
        rating: user.rating ?? 0,
        institute: instituteOf.get(user.organization?.trim() ?? '') ?? null,
        country: user.country?.trim() ?? '',
        picture: user.avatar && !user.avatar.includes('no-avatar') ? user.avatar : '',
        seenAt: user.lastOnlineTimeSeconds ?? 0,
      },
    ]),
  );
}

/**
 * Asks Codeforces for the cards of `handles` and `owner`, about 450 handles in one request, and stores them. A
 * background read says so in `options`.
 */
export async function loadFriendCards(
  owner: string,
  handles: readonly string[],
  options?: Partial<CallOptions>,
): Promise<FriendCards> {
  const users: User[] = [];
  for (const batch of userInfoBatches([...handles, owner]))
    users.push(...(await getUsersInfo(batch, MAX_UNKNOWN_FRIENDS, options)));
  const cards = await friendCardsOf(users);
  await storeFriendCards(owner, cards);
  return cards;
}

/** Cards of friends the stored answer does not know yet, from profiles this browser already holds. Asks for nothing. */
export async function knownCardsOf(handles: readonly string[]): Promise<FriendCards> {
  const known = await Promise.all(handles.slice(0, MAX_NEW_FRIENDS).map(peekUserInfo));
  return friendCardsOf(known.flatMap((entry) => entry?.value ?? []));
}
