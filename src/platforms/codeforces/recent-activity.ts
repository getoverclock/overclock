import type { RecentAction } from './api/types';
import { VISIT_GAP_MS } from './seen-posts';

/**
 * One post in the answer of the API method `recentActions`: its id, when something last happened on it, and when each
 * comment by somebody else was written. Times are Unix seconds.
 */
export type RecentPost = readonly [blogEntryId: number, newestAt: number, commentTimes: readonly number[]];

/** What the row of a post in the recent actions of home says. */
export interface PostActivity {
  /** Unix seconds. */
  readonly newestAt: number;
  /** Comments since the user's last visit to home; 0 on the first visit. */
  readonly newComments: number;
}

/** The posts of an API answer. The user's own comments are not new to the user, so they only count for the time. */
export function recentPostsOf(actions: readonly RecentAction[], ownHandle: string): RecentPost[] {
  const posts = new Map<number, { newestAt: number; comments: Set<number>; times: number[] }>();
  for (const { timeSeconds, blogEntry, comment } of actions) {
    if (!blogEntry) continue;
    const post = posts.get(blogEntry.id) ?? { newestAt: 0, comments: new Set(), times: [] };
    posts.set(blogEntry.id, post);
    post.newestAt = Math.max(post.newestAt, timeSeconds);
    if (!comment || post.comments.has(comment.id)) continue;
    post.comments.add(comment.id);
    if (comment.commentatorHandle.toLowerCase() !== ownHandle.toLowerCase())
      post.times.push(comment.creationTimeSeconds);
  }
  return [...posts].map(([id, { newestAt, times }]) => [id, newestAt, times]);
}

/** The row of each post, for a user whose last visit to home was at `lastVisitMs`, or 0 for none. */
export function activityOf(posts: readonly RecentPost[], lastVisitMs: number): ReadonlyMap<number, PostActivity> {
  return new Map(
    posts.map(([id, newestAt, times]) => [
      id,
      { newestAt, newComments: lastVisitMs ? times.filter((time) => time * 1000 > lastVisitMs).length : 0 },
    ]),
  );
}

/** What this browser keeps of the visits to home, in milliseconds. */
export interface HomeVisit {
  /** When home was last on screen. */
  readonly at: number;
  /** The end of the visit before that one; 0 when there was none. */
  readonly before: number;
}

const timeOf = (value: unknown): number => (typeof value === 'number' && value > 0 ? value : 0);

/**
 * The visits after home came on screen at `now`. A visit goes on while home comes back within `VISIT_GAP_MS`, so the
 * counts stay when the user reads one post and returns.
 */
export function withHomeVisit(stored: unknown, now: number): HomeVisit {
  const { at, before } = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>;
  const last = timeOf(at);
  // A time after `now` comes from a clock that was set back: it says nothing about a gap.
  const isSameVisit = now >= last && now - last < VISIT_GAP_MS;
  return { at: now, before: isSameVisit ? timeOf(before) : Math.min(last, now) };
}
