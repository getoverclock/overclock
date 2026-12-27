/** Posts the home page remembers for its "Here on your last visit" line: enough for the ten of one visit and a few visits back. */
export const MAX_SEEN_POSTS = 50;

/** A visit to home ends once home was off the screen this long: a post read in between is part of the visit. */
export const VISIT_GAP_MS = 30 * 60_000;

/** What home remembers of its visits. Each list has the newest visit first and at most `MAX_SEEN_POSTS` ids. */
export interface SeenPosts {
  /** When home was last on screen, in ms. */
  readonly at: number;
  /** The posts of the visits before the last one: during that visit every other post is new. */
  readonly before: readonly number[];
  /** The posts of all visits, the last one included. */
  readonly ids: readonly number[];
}

/** The post ids in a stored or imported value: whole numbers, each once, at most `MAX_SEEN_POSTS`. */
function postIdsOf(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((id: unknown): id is number => Number.isSafeInteger(id) && Number(id) > 0);
  return [...new Set(ids)].slice(0, MAX_SEEN_POSTS);
}

/** The visits in a stored or imported value. A value of another shape reads as no visit. */
export function seenPostsOf(value: unknown): SeenPosts {
  const { at, before, ids } = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  return { at: typeof at === 'number' && at > 0 ? at : 0, before: postIdsOf(before), ids: postIdsOf(ids) };
}

/** The posts seen on visits before the one that is on at `now`. */
export function postsSeenBefore(stored: unknown, now: number): readonly number[] {
  const { at, before, ids } = seenPostsOf(stored);
  // A time after `now` comes from a clock that was set back: it says nothing about a gap.
  return now >= at && now - at < VISIT_GAP_MS ? before : ids;
}

/** The visits after home showed `shown` at `now`. */
export function withPostsSeen(stored: unknown, shown: readonly number[], now: number): SeenPosts {
  return { at: now, before: postsSeenBefore(stored, now), ids: postIdsOf([...shown, ...seenPostsOf(stored).ids]) };
}

/** The visits of this browser and those of a backup, or null when the backup adds no post. */
export function joinSeenPosts(here: unknown, incoming: unknown): SeenPosts | null {
  const [mine, added] = [seenPostsOf(here), seenPostsOf(incoming)];
  const ids = postIdsOf([...mine.ids, ...added.ids]);
  if (ids.length === mine.ids.length) return null;
  return { at: mine.at, before: postIdsOf([...mine.before, ...added.before]), ids };
}
