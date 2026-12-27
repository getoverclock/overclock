import { pagePerson } from './page-person';

describe('pagePerson', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is nobody on the own pages, in any case, and on pages of nobody', () => {
    for (const path of ['/profile/Viewer', '/submissions/viewer', '/contests/with/viewer', '/problemset', '/profile/'])
      expect(pagePerson(path, 'viewer')).toBeNull();
  });

  it('reads the handle and its rank from the profile', () => {
    document.body.innerHTML =
      '<div class="userbox"><div class="main-info"><h1><a class="rated-user user-violet" href="/profile/Alice">Alice</a></h1></div></div>';
    expect(pagePerson('/profile/alice', 'viewer')).toEqual({
      handle: 'Alice',
      rankClass: 'user-violet',
      onProfile: true,
    });
  });

  it('knows the other pages of a person, also when signed out', () => {
    for (const path of ['/submissions/alice', '/submissions/alice/page/2', '/contests/with/alice'])
      expect(pagePerson(path, '')).toEqual({ handle: 'alice', rankClass: '', onProfile: false });
  });
});
