import { describe, expect, it } from 'vitest';

import { focusOwnsListKeys } from './list-keys';

describe('focusOwnsListKeys', () => {
  document.body.innerHTML = `
    <button id="b">Random unsolved</button>
    <a id="a" href="/problemset/status">Status</a>
    <input id="i"><select id="s"></select><summary id="m">More</summary>
    <div id="r" role="button" tabindex="0">Peek</div>
    <table><tr id="row" tabindex="0"><td>2297E</td></tr></table>`;
  const byId = (id: string): Element => document.querySelector(`#${id}`)!;

  it('leaves Enter and Space to a focused button, link, field, summary or role button', () => {
    for (const id of ['b', 'a', 'i', 's', 'm', 'r']) expect(focusOwnsListKeys(byId(id))).toBe(true);
  });

  it('lets the list keys act after a Copy button left the focus in a read-only text area', () => {
    const copied = document.createElement('textarea');
    copied.readOnly = true;
    expect(focusOwnsListKeys(copied)).toBe(false);
    expect(focusOwnsListKeys(document.createElement('textarea'))).toBe(true);
  });

  it('lets the list keys act on the page body, the root or a row', () => {
    expect(focusOwnsListKeys(null)).toBe(false);
    expect(focusOwnsListKeys(document.body)).toBe(false);
    expect(focusOwnsListKeys(document.documentElement)).toBe(false);
    expect(focusOwnsListKeys(byId('row'))).toBe(false);
  });
});
