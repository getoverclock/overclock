import { LAB_HANDLE, LAB_POSTS, recentActionsAnswer, withHomeAside } from './derived-home';

const PAGE = `<div class="lang-chooser"><a href="/profile/someone">someone</a> | <a href="/abc/logout">Logout</a></div>
<div id="sidebar" class="left"><div class="roundbox sidebox">old</div></div>
<div id="pageContent">posts</div>`;

describe('withHomeAside', () => {
  it('replaces the boxes and the account, and keeps the posts', () => {
    const html = withHomeAside(PAGE, [{ id: 1, name: 'Lab Round (Div. 2)', time: '01:00:00', hasRegister: true }]);
    document.body.innerHTML = html;
    expect([...document.querySelectorAll('#sidebar > .sidebox')]).toHaveLength(5);
    expect(document.querySelectorAll('.recent-actions li')).toHaveLength(LAB_POSTS.length);
    expect(document.querySelector('#pageContent')?.textContent).toBe('posts');
    expect(document.querySelector('.lang-chooser a')?.textContent).toBe(LAB_HANDLE);
    expect(html).not.toContain('old');
  });

  it('leaves the box of contests out when none is ahead', () => {
    expect(withHomeAside(PAGE, [])).not.toContain('Pay attention');
  });

  it('refuses a page without an aside', () => {
    expect(() => withHomeAside('<div></div>', [])).toThrow('no aside');
  });
});

describe('recentActionsAnswer', () => {
  it('names every post, with comments of the last day on the fresh ones only', () => {
    const now = 1_900_000_000_000;
    const { result } = JSON.parse(recentActionsAnswer(now, 3)) as {
      result: { timeSeconds: number; blogEntry: { id: number } }[];
    };
    expect(new Set(result.map(({ blogEntry }) => blogEntry.id)).size).toBe(LAB_POSTS.length);
    expect(result.filter(({ timeSeconds }) => timeSeconds * 1000 > now - 86_400_000)).toHaveLength(6);
  });
});
