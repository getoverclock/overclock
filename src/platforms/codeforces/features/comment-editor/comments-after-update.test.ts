import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { readKeptComments } from '@/platforms/codeforces/kept-comments';

import { keepCommentsWrittenAfterUpdate } from './comments-after-update';

const PAGE = '/blog/entry/1';
const FORM = `<div class="comment"><table class="comment-table"><tbody><tr><td>
  <form class="commentReplyForm"><input type="hidden" name="commentId" value="">
    <input type="radio" name="locale" value="en"><input type="radio" name="locale" value="ru" checked>
    <textarea name="replyContent"></textarea>
    <input type="submit" value="Post"><input type="button" class="preview"><input type="button" class="cancel">
    <div class="previewBody"></div></form></td></tr></tbody></table></div>`;

const kept = async (): Promise<string[]> => Object.values((await readKeptComments()).current).map(({ text }) => text);

function write(text: string): HTMLTextAreaElement {
  const field = document.querySelector('textarea');
  if (!field) throw new Error('No field');
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  return field;
}

describe('a comment that is written after Overclock was updated', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    sessionStorage.clear();
    document.body.innerHTML = FORM;
    keepCommentsWrittenAfterUpdate({ page: PAGE, tab: 'old', handle: 'A', editedId: '' }, null);
  });

  it('is an unposted comment of its place on the next load', async () => {
    write('Typed after the update');
    expect((await readKeptComments()).current[`${PAGE}#new`]).toMatchObject({
      label: 'New comment',
      locale: 'ru',
      text: 'Typed after the update',
    });
  });

  it('does not come back when it is posted or emptied', async () => {
    write('Posted').form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(await kept()).toEqual([]);
    write('Emptied');
    write('');
    expect(await kept()).toEqual([]);
  });

  it('is kept with the words that the editor held when it stopped', async () => {
    const id = `${PAGE}#comment-7`;
    const place = 'comment-7';
    const held = {
      id,
      page: PAGE,
      place,
      label: 'Reply to a comment',
      text: 'Held',
      locale: 'en',
      at: Date.now(),
      tab: 'old',
    };
    keepCommentsWrittenAfterUpdate({ page: PAGE, tab: 'old', handle: 'A', editedId: '' }, held);
    expect(await kept()).toEqual(['Held']);
  });
});
