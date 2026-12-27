import { hasAsideColumn } from './aside-column';

describe('hasAsideColumn', () => {
  it.each([
    '/',
    '/index',
    '/contests',
    '/contests/2299,2300',
    '/contests/page/2',
    '/ratings',
    '/ratings/friends/true',
    '/blog/entry/159436',
    '/blog/tourist',
    '/problemset',
    '/problemset/page/2',
    '/problemset/standings',
    '/problemset/submit',
    '/problemset/problem/4/A',
    '/contest/2294',
    '/contest/2294/my',
    '/contest/2294/status',
    '/contest/2294/problem/A',
    '/gym/106905/problem/A',
    '/group/abc/contest/12/problem/B',
    '/group/abc/members',
    '/contestRegistration/2294',
    '/gyms',
    '/edu/course/2',
    '/catalog',
    '/apiHelp/methods',
    '/lists',
    '/help',
  ])('gives %s its column', (path) => {
    expect(hasAsideColumn(path)).toBe(true);
  });

  it.each([
    '/profile/tourist',
    '/friends',
    '/groups',
    '/groups/my',
    '/top',
    '/recent-actions',
    '/search',
    '/settings/general',
    '/usertalk',
    '/favourite/problems',
    '/calendar',
    '/submissions/tourist',
    '/contests/with/tourist',
    '/problemset/status',
    '/problemset/customtest',
    '/contest/2294/standings/friends/true',
    '/contest/2294/problems',
    '/contest/2294/submission/1',
    '/gym/106905/standings',
    '/a-page-that-codeforces-adds-later',
  ])('draws %s in full', (path) => {
    expect(hasAsideColumn(path)).toBe(false);
  });
});
