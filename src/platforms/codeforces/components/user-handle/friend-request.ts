import { OutsideTextError } from '@/core/features/error-log';

import { fetchNow } from '../../request-pace';
import { profilePath } from './user-handle';

/** A request exactly as Codeforces' profile page sends it when its friend star is clicked. */
export interface FriendRequest {
  readonly url: string;
  readonly init: RequestInit & { readonly body: string; readonly headers: Record<string, string> };
}

/**
 * Codeforces' own add or remove friend request: the profile page's script posts `friendUserId` and `isAdd` to
 * `/data/friend`, its jQuery setup adds `csrf_token` to the body, the `X-Csrf-Token` header and a random `rv`.
 */
export function buildFriendRequest(friendUserId: string, add: boolean, csrfToken: string): FriendRequest {
  const body = new URLSearchParams({ friendUserId, isAdd: add ? 'true' : 'false', csrf_token: csrfToken });
  return {
    url: `/data/friend?rv=${Math.random().toString(36).slice(2, 11)}`,
    init: {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Csrf-Token': csrfToken,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: body.toString(),
    },
  };
}

/** The numeric user id from a profile page's friend star, which only a signed-in visitor's page has. */
export function friendUserIdFromProfile(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.querySelector('img.friendStar[friendUserId]')?.getAttribute('friendUserId') ?? null;
}

/** The CSRF token Codeforces put in this page. */
export function pageCsrfToken(doc: Document = document): string {
  return (
    doc.querySelector('meta[name="X-Csrf-Token"]')?.getAttribute('content') ??
    doc.querySelector('.csrf-token[data-csrf]')?.getAttribute('data-csrf') ??
    ''
  );
}

/**
 * Adds or removes `handle` as a friend of the signed-in user. Runs only from a click on the card's button: reads the
 * user id from the profile page, then sends Codeforces' own request. Resolves when Codeforces confirms, and rejects
 * with Codeforces' reason, or a plain one, when it does not.
 */
export async function changeFriend(handle: string, add: boolean): Promise<void> {
  const csrf = pageCsrfToken();
  if (!csrf) throw new Error('Sign in to Codeforces again.');
  const sayNoAnswer = (): never => {
    throw new Error('Could not reach Codeforces. Try again.');
  };
  const profile = await fetchNow(profilePath(handle), {
    credentials: 'include',
    signal: AbortSignal.timeout(30_000),
  }).catch(sayNoAnswer);
  if (!profile.ok) throw new Error('Could not open the profile.');
  const userId = friendUserIdFromProfile(await profile.text().catch(sayNoAnswer));
  if (!userId) throw new Error('Codeforces did not offer this change.');
  const request = buildFriendRequest(userId, add, csrf);
  const response = await fetchNow(request.url, { ...request.init, signal: AbortSignal.timeout(30_000) }).catch(
    sayNoAnswer,
  );
  if (!response.ok) throw new Error(response.status === 403 ? 'Codeforces refused the change.' : 'Network error.');
  const result = (await response.json().catch(() => null)) as { success?: string; reason?: string } | null;
  if (result?.success !== 'true') throw new OutsideTextError(result?.reason ?? 'Codeforces refused the change.');
}
