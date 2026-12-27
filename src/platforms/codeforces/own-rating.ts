import { currentHandle } from './session';

/** The site's own `localStorage`, because the next contest is chosen before extension storage can answer. */
const KEY = 'oc-own-rating';

const listeners = new Set<() => void>();

/** Calls `listener` when a read brings another rating than the one known until then. */
export function onOwnRatingChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function rememberOwnRating(handle: string, rating: number): void {
  const before = savedOwnRating(handle);
  try {
    localStorage.setItem(KEY, `${handle.toLowerCase()}:${String(rating)}`);
  } catch {
    // The site may block storage; the rating then counts as unknown.
  }
  if (rating !== before) for (const listener of listeners) listener();
}

/** The rating an earlier visit read for `handle`, 0 for an unrated user, or null when this browser has none. */
export function savedOwnRating(handle: string): number | null {
  try {
    const [owner, rating] = localStorage.getItem(KEY)?.split(':') ?? [];
    return owner === handle.toLowerCase() && rating && /^-?\d+$/.test(rating) ? Number(rating) : null;
  } catch {
    return null;
  }
}

/**
 * The signed-in user's rating as an earlier read stored it: 0 for a user without one, `null` when it was never read
 * or nobody is signed in.
 */
export function knownOwnRating(): number | null {
  const handle = currentHandle();
  return handle ? savedOwnRating(handle) : null;
}
