import { pageShell, shellKindOf } from './page-shell';

describe('shellKindOf', () => {
  it.each([
    ['/', 'read'],
    ['/blog/entry/159436', 'read'],
    ['/problemset/problem/2296/J', 'read'],
    ['/contest/2294/problem/A', 'read'],
    ['/gym/106905/problem/A', 'read'],
    ['/contest/2294/problems', 'read'],
    ['/help', 'read'],
    ['/apiHelp/methods', 'read'],
    ['/contest/2294/standings', 'wide'],
    ['/contest/2294/standings/friends/true', 'wide'],
    ['/problemset/standings', 'wide'],
    ['/problemset/status', 'full'],
    ['/problemset/status?my=on', 'full'],
    ['/contest/2294/status', 'full'],
    ['/contest/2294/submission/401180368', 'full'],
    ['/submissions/tourist', 'full'],
    ['/problemset', null],
    ['/contests', null],
    ['/profile/tourist', null],
    ['/settings/general', null],
    ['/contest/2294', null],
    ['/contest/2294/my', null],
  ] as const)('%s is %s', (path, kind) => {
    expect(shellKindOf(new URL(path, 'https://codeforces.com').pathname)).toBe(kind);
  });
});

describe('pageShell', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it.each([
    ['/', true, false],
    ['/blog/entry/159436', false, true],
    ['/blog/tourist', false, true],
    ['/top', false, true],
    ['/topics', false, false],
    ['/help', false, false],
  ])('on %s the marks of home and of a page of posts are %s and %s', (path, isHome, hasPosts) => {
    history.replaceState(null, '', path);
    const shell = document.createElement('div');
    pageShell.adapt(shell);
    expect(shell.hasAttribute('data-oc-home')).toBe(isHome);
    expect(shell.hasAttribute('data-oc-posts')).toBe(hasPosts);
    pageShell.revert?.(shell);
    expect(shell.getAttributeNames()).toEqual([]);
  });
});
