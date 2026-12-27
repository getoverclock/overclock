import { getUsersInfo, peekUserInfo, usersInfoOnTheWay } from '../api/queries';
import type { User } from '../api/types';
import { detailsOf, hasFreshDetails, loadPeople, type PersonCard, updatePeople, withLookedUp } from './people-store';

/** Each handle Codeforces does not know costs one more request. */
const MAX_UNKNOWN_HANDLES = 1;

/**
 * Names, ratings and pictures of `handles`, each part given to `show` as it comes: from the profiles this browser read
 * in the last day, from a request that is on its way already (the daily refresh of the friends), and the rest with one
 * request to the public API. They stay in the people cache of `owner`; a visitor without a handle keeps none. An
 * aborted `signal` drops a request that still waits for its turn.
 */
export async function readPeopleDetails(
  owner: string,
  handles: readonly string[],
  signal: AbortSignal,
  show: (cards: readonly PersonCard[]) => void,
): Promise<void> {
  const give = async (cards: readonly PersonCard[]): Promise<void> => {
    if (cards.length === 0) return;
    show(cards);
    if (owner) await updatePeople(owner, (doc) => withLookedUp(doc, cards));
  };
  const giveUsers = (users: readonly User[]): Promise<void> => {
    const readAt = Date.now();
    return give(users.map((user) => detailsOf(user, readAt)));
  };
  const ask = async (missing: readonly string[]): Promise<void> => {
    if (missing.length > 0) await giveUsers(await getUsersInfo(missing, MAX_UNKNOWN_HANDLES, { signal }));
  };

  const [kept, stored] = await Promise.all([Promise.all(handles.map(peekUserInfo)), owner ? loadPeople(owner) : null]);
  const cards = handles.flatMap((handle, i) => {
    const entry = kept[i];
    // The daily refresh may have stored the person since the palette read the cache.
    const card = entry?.value ? detailsOf(entry.value, entry.at) : stored?.people[handle.toLowerCase()];
    return card && hasFreshDetails(card) ? [card] : [];
  });
  const known = new Set(cards.map(({ handle }) => handle.toLowerCase()));
  let missing = handles.filter((handle) => !known.has(handle.toLowerCase()));
  const parts = [give(cards)];
  for (const { handles: asked, answer } of usersInfoOnTheWay()) {
    const shared = new Set(missing.filter((handle) => asked.has(handle.toLowerCase())));
    if (shared.size === 0) continue;
    missing = missing.filter((handle) => !shared.has(handle));
    const wanted = new Set([...shared].map((handle) => handle.toLowerCase()));
    parts.push(
      answer.then(
        (users) => giveUsers(users.filter(({ handle }) => wanted.has(handle.toLowerCase()))),
        () => ask([...shared]),
      ),
    );
  }
  await Promise.all([...parts, ask(missing)]);
}
