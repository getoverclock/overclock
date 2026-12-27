import { describe, expect, it } from 'vitest';

import { dressForm } from './dressing';
import {
  chooseLocale,
  commentTable,
  formErrors,
  localeOf,
  NEW_COMMENT,
  openerOf,
  placeOpenedBy,
  readNativeForm,
} from './native-form';
import { arrivalAt } from './thread-look';

const FORM = `<div class="comment"><table class="comment-table"><tbody><tr><td class="left"><div class="avatar"></div></td><td class="right">
  <form class="commentReplyForm"><input type="hidden" name="commentId" value="ID">
    <table><tbody><tr><td><label><input type="radio" name="locale" value="en" checked><span>In English</span></label>
      <label><input type="radio" name="locale" value="ru"><span>In Russian</span></label></td></tr>
    <tr><td><div class="editor"><div class="tools"></div><textarea name="replyContent" style="width: 100%; height: 20em;"></textarea></div>
      <span class="error for__content" style="display: none;">Old words</span></td></tr>
    <tr><td><input type="submit" value="Post"><input type="button" class="preview" value="Preview"><input type="button" class="cancel" value="Cancel"></td></tr></tbody></table>
    <div class="previewBody"></div></form></td></tr></tbody></table></div>`;

function open(id = ''): HTMLFormElement {
  document.body.innerHTML = FORM.replace('ID', id);
  const form = document.querySelector('form');
  if (!form) throw new Error('No form');
  return form;
}
function read(form: HTMLFormElement) {
  const native = readNativeForm(form);
  if (!native) throw new Error('The form is not read');
  return native;
}

describe('the native form', () => {
  it('is read with its place, and left alone when a part is missing', () => {
    expect(read(open()).place).toBe(NEW_COMMENT);
    expect(read(open('comment-7')).place).toBe('comment-7');
    const form = open();
    form.querySelector('.preview')?.remove();
    expect(readNativeForm(form)).toBeNull();
  });

  it('is the same after the editor took its dress off, and no element moves', () => {
    const native = read(open());
    const before = document.body.innerHTML;
    const order = [...document.querySelectorAll('*')];
    const { undress } = dressForm(native);
    expect([...document.querySelectorAll('*')]).toEqual(order);
    expect(native.post.closest('[data-oc-editor-part=gone]')).not.toBeNull();
    expect(native.textarea.closest('[data-oc-editor-part=gone]')).toBeNull();
    expect(native.preview.closest('[data-oc-editor-part=gone]')).toBeNull();
    undress();
    expect(document.body.innerHTML).toBe(before);
  });

  it('changes the language in the form itself, and reads only errors that are shown', () => {
    const native = read(open());
    chooseLocale(native, 'ru');
    expect(localeOf(native)).toBe('ru');
    expect(formErrors(native)).toBe('');
    native.form.querySelector<HTMLElement>('.error')?.removeAttribute('style');
    expect(formErrors(native)).toBe('Old words');
  });

  it('finds the comment itself and not the short table that Codeforces keeps for a hidden one', () => {
    const table = (inside: string): string =>
      `<table class="comment-table" commentId="7"><tbody><tr><td>${inside}</td></tr></tbody></table>`;
    document.body.innerHTML = `<div class="hidden-comment">${table('')}</div><div class="shown-comment">${table('<div class="comment-content">Text</div><div class="reply"><a class="comment-7 en false">Reply</a></div>')}</div>`;
    expect(commentTable('comment-7')?.textContent).toContain('Text');
    expect(openerOf('comment-7')?.textContent).toBe('Reply');
    expect(commentTable('comment-8')).toBeNull();
  });

  it('knows which links open a form', () => {
    document.body.innerHTML =
      '<a class="new-root-comment"><span></span></a><div class="comment-table"><div class="reply"><a class="comment-7 en">Reply</a></div><a class="comment-8">#</a></div>';
    const opened = [...document.querySelectorAll('span, a')].map(placeOpenedBy);
    expect(opened).toEqual([NEW_COMMENT, NEW_COMMENT, 'comment-7', null]);
  });
});

describe('arrivalAt', () => {
  const arrivedAt = (page: ParentNode, handle: string, place: string, before: string[]): string | undefined =>
    arrivalAt(page, handle, place, before, [])?.id;

  const comment = (id: string, handle: string, answers = ''): string =>
    `<div class="comment"><table class="comment-table" commentId="${id}"><tbody><tr><td><div class="avatar"><a class="rated-user" href="/profile/${handle}">${handle}</a></div></td></tr></tbody></table>${answers}</div>`;

  it('finds only a comment of this person, at this place, that was not there', () => {
    document.body.innerHTML = `<div class="comments"><ul><li>${comment('1', 'other', `<ul class="comment-1"><li>${comment('2', 'lab_member')}</li><li>${comment('3', 'lab_member')}</li></ul>`)}</li><li>${comment('4', 'other')}</li></ul></div>`;
    expect(arrivedAt(document, 'Lab_Member', 'comment-1', ['1', '2'])).toBe('comment-3');
    expect(arrivedAt(document, 'lab_member', 'comment-1', ['1', '2', '3'])).toBeUndefined();
    expect(arrivedAt(document, 'lab_member', NEW_COMMENT, [])).toBeUndefined();
    expect(arrivedAt(document, 'other', NEW_COMMENT, ['1'])).toBe('comment-4');
  });

  it('finds an edit by the version of the comment', () => {
    const page = (count: string): Document =>
      new DOMParser().parseFromString(`<span commentId="7" ${count}></span>`, 'text/html');
    expect(arrivedAt(page('revisionCount="2"'), 'lab_member', 'edit-7', ['1'])).toBe('comment-7');
    expect(arrivedAt(page('revisionCount="2"'), 'lab_member', 'edit-7', ['2'])).toBeUndefined();
    expect(arrivedAt(page(''), 'lab_member', 'edit-7', ['1'])).toBeUndefined();
  });
});
