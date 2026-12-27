import { handleOfLink, profilePath, rankClassForRating, renderUserHandle } from './user-handle';

function linkTo(href: string): HTMLAnchorElement {
  const link = document.createElement('a');
  link.setAttribute('href', href);
  return link;
}

describe('renderUserHandle', () => {
  it.each([
    [1100, 'user-gray'],
    [1200, 'user-green'],
    [1400, 'user-cyan'],
    [1600, 'user-blue'],
    [1900, 'user-violet'],
    [2100, 'user-orange'],
    [2400, 'user-red'],
  ])('draws rating %i with the Codeforces class %s', (rating, rankClass) => {
    const link = renderUserHandle({ handle: 'alice', rating });
    expect(link.tagName).toBe('A');
    expect(link.className).toBe(`oc-user ${rankClass} notranslate`);
    expect(link.getAttribute('href')).toBe('/profile/alice');
    expect(link.dataset.ocUser).toBe('alice');
    expect(link.textContent).toBe('alice');
    expect(link.querySelector('.legendary-user-first-letter')).toBeNull();
  });

  it('marks the first letter of a legendary handle as Codeforces does', () => {
    const link = renderUserHandle({ handle: 'tourist', rating: 3500 });
    expect(link.className).toBe('oc-user user-legendary notranslate');
    expect(link.innerHTML).toBe('<span class="legendary-user-first-letter">t</span>ourist');
  });

  it('draws an unrated user as Codeforces does, with user-black', () => {
    expect(renderUserHandle({ handle: 'newbie' }).className).toBe('oc-user user-black notranslate');
    expect(renderUserHandle({ handle: 'newbie', rating: 0 }).className).toBe('oc-user user-black notranslate');
  });

  it('takes the rank class read from the page over the rating', () => {
    const link = renderUserHandle({ handle: 'bob', rating: 1500, rankClass: 'rated-user user-orange' });
    expect(link.className).toBe('oc-user user-orange notranslate');
  });

  it('turns the card, the friend mark and the size off or on only when asked', () => {
    const plain = renderUserHandle({ handle: 'bob' });
    expect(plain.dataset.ocCard).toBeUndefined();
    expect(plain.dataset.ocMark).toBeUndefined();
    expect(plain.dataset.ocSize).toBeUndefined();

    const own = renderUserHandle({ handle: 'bob' }, { hoverCard: false, friendMark: false, size: 'small' });
    expect(own.dataset.ocCard).toBe('off');
    expect(own.dataset.ocMark).toBe('off');
    expect(own.dataset.ocSize).toBe('small');
    expect(renderUserHandle({ handle: 'bob' }, { size: 'inherit' }).dataset.ocSize).toBeUndefined();
  });

  it('shows a label in place of the handle and keeps the profile link', () => {
    const link = renderUserHandle({ handle: 'averylonghandle', rating: 1700 }, { label: 'averylo…' });
    expect(link.textContent).toBe('averylo…');
    expect(link.dataset.ocUser).toBe('averylonghandle');
    expect(link.getAttribute('href')).toBe('/profile/averylonghandle');
  });

  it('adds the layout class of the place, a title and another href', () => {
    const link = renderUserHandle(
      { handle: 'bob', rating: 1300 },
      { className: 'oc-st-friend-name', title: 'bob: 3 solved', href: '/submissions/bob' },
    );
    expect(link.className).toBe('oc-user user-green oc-st-friend-name notranslate');
    expect(link.title).toBe('bob: 3 solved');
    expect(link.getAttribute('href')).toBe('/submissions/bob');
  });

  it('encodes the handle in the profile path', () => {
    expect(profilePath('a.b')).toBe('/profile/a.b');
    expect(profilePath('x y')).toBe('/profile/x%20y');
    expect(rankClassForRating(undefined)).toBe('user-black');
    expect(rankClassForRating(3000)).toBe('user-legendary');
  });
});

describe('handleOfLink', () => {
  it.each([
    ['/profile/a.b', 'a.b'],
    ['/profile/x?y', 'x'],
    ['/profile/x/', 'x'],
    ['https://codeforces.com/profile/x%20y#z', 'x y'],
  ])('reads the handle of %s', (href, handle) => {
    expect(handleOfLink(linkTo(href))).toBe(handle);
  });

  it('gives null for a link that does not point to a profile', () => {
    expect(handleOfLink(linkTo('/contest/1915'))).toBeNull();
    expect(handleOfLink(linkTo('/profile/'))).toBeNull();
  });
});
