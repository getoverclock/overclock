import type { KeptComment } from '@/platforms/codeforces/kept-comments';

import { WaitingTexts } from './waiting-texts';

const HEAD_ROW = `<div style="display: flow-root"><div class="title"><a name="comments">Comments (1)</a></div>
  <div class="comments-actions-div"><a href="#" class="new-root-comment">Write comment?</a></div></div>`;
const COMMENT = `<div class="comment"><div class="comment-table" commentId="1"></div><ul class="comment-1"><li></li></ul></div>`;

const kept = (place: string): KeptComment => ({
  id: `/blog/entry/1#${place}`,
  page: '/blog/entry/1',
  place,
  label: 'New comment',
  text: 'Words',
  locale: 'en',
  at: 1,
  tab: 'one',
});

describe('a text that was not posted', () => {
  it.each([
    ['a thread', COMMENT],
    ['an entry without comments', ''],
  ])(
    'stands under the title row of %s, which holds only what Codeforces and the count put there',
    (_name, comments) => {
      document.body.innerHTML = `<div class="comments">${HEAD_ROW}${comments}</div>`;
      const before = document.body.innerHTML;
      const texts = new WaitingTexts(() => undefined);
      texts.show(kept('new'));
      const headRow = document.querySelector('.comments')!.firstElementChild!;
      expect(headRow.querySelector('.oc-comment-waiting')).toBeNull();
      expect(headRow.nextElementSibling?.className).toContain('oc-comment-waiting');
      expect(headRow.querySelector('.oc-comment-waits')?.textContent).toBe('1 text waits');
      texts.hide('new');
      expect(document.body.innerHTML).toBe(before);
    },
  );

  it('stands before the answers of the comment it answers', () => {
    document.body.innerHTML = `<div class="comments">${HEAD_ROW}${COMMENT}</div>`;
    new WaitingTexts(() => undefined).show(kept('comment-1'));
    expect(document.querySelector('ul.comment-1')?.firstElementChild?.firstElementChild?.className).toContain(
      'oc-comment-waiting',
    );
  });
});
