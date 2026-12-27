import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildFriendRequest, changeFriend, friendUserIdFromProfile, pageCsrfToken } from './friend-request';

describe('buildFriendRequest', () => {
  it("sends what the profile page's own star script sends", () => {
    const add = buildFriendRequest('422', true, 'f965d6');
    expect(add.url).toMatch(/^\/data\/friend\?rv=[a-z0-9]+$/);
    expect(add.init.method).toBe('POST');
    expect(add.init.credentials).toBe('include');
    expect(add.init.headers['X-Csrf-Token']).toBe('f965d6');
    expect(add.init.headers['Content-Type']).toBe('application/x-www-form-urlencoded; charset=UTF-8');
    expect(Object.fromEntries(new URLSearchParams(add.init.body))).toEqual({
      friendUserId: '422',
      isAdd: 'true',
      csrf_token: 'f965d6',
    });
    expect(new URLSearchParams(buildFriendRequest('422', false, 'x').init.body).get('isAdd')).toBe('false');
  });
});

describe('friendUserIdFromProfile', () => {
  it('reads the numeric id from the friend star', () => {
    const html = `<div class="userbox"><a class="rated-user user-legendary" href="/profile/tourist">tourist</a>
      <img class="removeFriend friendStar" friendUserId="422" src="star.png"/></div>`;
    expect(friendUserIdFromProfile(html)).toBe('422');
    expect(friendUserIdFromProfile('<div></div>')).toBeNull();
  });
});

describe('pageCsrfToken', () => {
  it('reads the token Codeforces puts in the page head', () => {
    const doc = new DOMParser().parseFromString(
      '<html><head><meta name="X-Csrf-Token" content="abc123"/></head><body></body></html>',
      'text/html',
    );
    expect(pageCsrfToken(doc)).toBe('abc123');
  });
});

describe('changeFriend', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.head.replaceChildren();
  });

  it.each([
    ['the profile page', 0],
    ['the change', 1],
  ])('gives up after 30 s when Codeforces does not answer %s', async (_name, answered) => {
    const token = document.createElement('meta');
    token.name = 'X-Csrf-Token';
    token.content = 'tok';
    document.head.append(token);
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    const request = vi.fn<typeof fetch>(() => Promise.reject(new DOMException('too slow', 'TimeoutError')));
    if (answered) request.mockResolvedValueOnce(new Response('<img class="friendStar" friendUserId="422">'));
    vi.stubGlobal('fetch', request);
    await expect(changeFriend('tourist', true)).rejects.toThrow('Could not reach Codeforces. Try again.');
    expect(timeout).toHaveBeenLastCalledWith(30_000);
    expect(request.mock.calls.map(([, init]) => init?.signal)).toEqual(Array(answered + 1).fill(limit.signal));
  });
});
