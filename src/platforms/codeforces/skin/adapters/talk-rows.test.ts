import { talkRows } from './talk-rows';

const person = (handle: string): string =>
  `<td><div class="avatar"><a href="/profile/${handle}"></a><div><a href="/profile/${handle}">${handle}</a></div></div></td>`;

function page(read: boolean, isOwn = false): HTMLTableRowElement {
  document.body.innerHTML = `
    <div class="lang-chooser"><div><a href="/profile/me">me</a></div></div>
    <div class="usertalks"><table><tbody><tr>
      ${isOwn ? person('me') + person('friend') : person('friend') + person('me')}
      <td class="talk-text">Hello</td>
      <td><div style="margin: 1em 0;">Has been sent</div>${read ? '<div style="margin: 1em 0;">Has been read</div>' : ''}</td>
    </tr></tbody></table></div>`;
  const row = document.querySelector('tr');
  if (!row) throw new Error('no row');
  return row;
}

describe('talkRows', () => {
  it('marks the owner cell and the unread row, twice safely, and reverts', () => {
    const row = page(false);
    expect(row.matches(talkRows.selector)).toBe(true);
    talkRows.adapt(row);
    talkRows.adapt(row);
    expect(row.hasAttribute('data-oc-talk-row')).toBe(true);
    expect(row.parentElement?.hasAttribute('data-oc-talk-rows')).toBe(true);
    expect(row.hasAttribute('data-oc-talk-unread')).toBe(true);
    expect(row.querySelectorAll('[data-oc-talk-self]')).toHaveLength(1);
    expect(row.cells[1]?.hasAttribute('data-oc-talk-self')).toBe(true);

    talkRows.revert?.(row);
    expect(row.hasAttribute('data-oc-talk-row')).toBe(false);
    expect(row.parentElement?.hasAttribute('data-oc-talk-rows')).toBe(false);
    expect(row.querySelectorAll('[data-oc-talk-self]')).toHaveLength(0);
  });

  it('marks a message that the owner wrote, and reverts it', () => {
    const received = page(true);
    talkRows.adapt(received);
    expect(received.hasAttribute('data-oc-talk-own')).toBe(false);
    const row = page(true, true);
    talkRows.adapt(row);
    expect(row.hasAttribute('data-oc-talk-own')).toBe(true);
    talkRows.revert?.(row);
    expect(row.hasAttribute('data-oc-talk-own')).toBe(false);
  });

  it('keeps the words on both sides of a hidden line break apart, and reverts it', () => {
    const row = page(true);
    const text = row.querySelector('.talk-text');
    if (!text) throw new Error('no text');
    text.innerHTML = 'On Sunday?<br>We need one more.';
    talkRows.adapt(row);
    expect(text.textContent).toBe('On Sunday? We need one more.');
    talkRows.revert?.(row);
    expect(text.innerHTML).toBe('On Sunday?<br>We need one more.');
  });

  it('marks the head row of the list, and reverts it', () => {
    const row = page(true);
    const head = document.createElement('tr');
    head.innerHTML = '<th>Author</th><th>Recipient</th><th>Message</th><th></th>';
    row.before(head);
    talkRows.adapt(head);
    expect(head.hasAttribute('data-oc-talk-head')).toBe(false);
    talkRows.adapt(row);
    expect(head.hasAttribute('data-oc-talk-head')).toBe(true);
    talkRows.revert?.(head);
    expect(head.hasAttribute('data-oc-talk-head')).toBe(false);
  });

  it('leaves a read row without the unread mark, and says that it was read', () => {
    const row = page(true);
    talkRows.adapt(row);
    expect(row.cells[3]?.title).toBe('Has been sent\nHas been read');
    expect(row.hasAttribute('data-oc-talk-unread')).toBe(false);
  });
});
