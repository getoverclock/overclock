import { newEntryHref, rememberNewEntryLink } from './new-entry-link';

const LINK = '<a href="/blog/entry/new/77">Write new entry</a>';

async function open(path: string, content: string, handle = 'Me'): Promise<void> {
  history.replaceState(null, '', path);
  document.body.innerHTML = `<div id="pageContent">${content}</div>`;
  await rememberNewEntryLink(handle);
}

describe('the link to a new blog entry', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('is the own blog until a page shows the link of Codeforces', async () => {
    expect(newEntryHref('Me')).toBe('/blog/Me');
    await open('/problemset', LINK);
    expect(newEntryHref('Me')).toBe('/blog/Me');
  });

  it.each(['/profile/me', '/blog/Me'])('comes from %s and stays with this account', async (path) => {
    await open(path, LINK);
    expect(newEntryHref('Me')).toBe('/blog/entry/new/77');
    expect(newEntryHref('other')).toBe('/blog/other');
  });

  it.each([
    ['the profile of another person', '/profile/other', LINK],
    ['a post', '/blog/entry/5', LINK],
    ['the words of a post on the own blog', '/blog/me', `<div class="ttypography">${LINK}</div>`],
    ['an address of another form', '/blog/me', '<a href="/blog/entry/new/77/evil">x</a>'],
  ])('never comes from %s', async (_, path, content) => {
    await open(path, content);
    expect(newEntryHref('Me')).toBe('/blog/Me');
  });
});
