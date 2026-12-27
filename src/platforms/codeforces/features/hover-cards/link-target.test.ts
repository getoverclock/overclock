import { describe, expect, it } from 'vitest';

import { hoverTargetOf, looksLikeContestName, targetId } from './link-target';

const at = (path: string, text = '', current = '/'): ReturnType<typeof hoverTargetOf> =>
  hoverTargetOf(new URL(path, 'https://codeforces.com'), text, current);

describe('hoverTargetOf', () => {
  it.each([
    ['/problemset/problem/1932/C', '1932C', false],
    ['/contest/1932/problem/C', '1932C', false],
    ['/contest/1932/problem/b1', '1932B1', false],
    ['/gym/104114/problem/A', '104114A', true],
    ['/problemset/problem/1932/C/', '1932C', false],
  ])('reads %s as a problem', (path, key, gym) => {
    expect(at(path)).toMatchObject({ kind: 'problem', key, gym });
  });

  it.each([['/contest/1932'], ['/contest/1932/']])('reads %s as a contest', (path) => {
    expect(at(path, 'Enter')).toMatchObject({ kind: 'contest' });
  });

  it('reads a contest sub page only when the link shows the contest name', () => {
    expect(at('/contest/1932/standings', 'Codeforces Round 927 (Div. 3)')).toMatchObject({
      kind: 'contest',
      contestId: 1932,
    });
    expect(at('/contest/1932/standings', 'Standings')).toBeNull();
    expect(at('/contest/1932/status', 'Status of the round')).toBeNull();
  });

  it.each([
    ['/profile/tourist', 'tourist'],
    ['/profile/a.b-c_d/', 'a.b-c_d'],
  ])('reads %s as a handle', (path, handle) => {
    expect(at(path)).toEqual({ kind: 'user', handle });
  });

  it.each([
    '/group/abc/contest/1/problem/A',
    '/problemset/problem/1932/C/extra',
    '/profile/tourist/blog',
    '/contest/1932/submission/123',
    '/problemset',
    '/blog/entry/123',
    '/contests',
    '/gym/104114',
    '/gym/104114/attachments',
  ])('gives no card for %s', (path) => {
    expect(at(path, 'x')).toBeNull();
  });

  it('gives no card for a link to the current page', () => {
    expect(at('/contest/1932/problem/C', '', '/contest/1932/problem/C')).toBeNull();
    expect(at('/profile/tourist', '', '/profile/tourist/')).toBeNull();
  });

  it('names targets so two links to one thing share a card id', () => {
    expect(targetId({ kind: 'user', handle: 'Tourist' })).toBe(targetId({ kind: 'user', handle: 'tourist' }));
  });
});

describe('looksLikeContestName', () => {
  it('accepts names and refuses action labels', () => {
    expect(looksLikeContestName('Educational Codeforces Round 160')).toBe(true);
    expect(looksLikeContestName('Enter the contest now')).toBe(false);
    expect(looksLikeContestName('Final standings')).toBe(false);
  });
});
