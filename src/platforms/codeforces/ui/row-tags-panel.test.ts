import { showMoreTagsButton, tagNodes } from './row-tags-panel';

function tagList(): HTMLElement {
  document.body.innerHTML = `<table class="problems"><tr><td><div id="tags"><a href="/a">a</a>, <a href="/b">b</a>,
    <a href="/a">a</a>, <a href="/c">c</a></div></td></tr></table>`;
  return document.querySelector<HTMLElement>('#tags')!;
}

describe('the button for all tags of a row', () => {
  it('says how many tags there are and keeps its number out of the text of the row', () => {
    const list = tagList();
    const text = list.textContent;
    showMoreTagsButton(list, 1, 3);
    showMoreTagsButton(list, 2, 3);
    const buttons = list.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Show all 3 tags');
    expect(buttons[0]?.dataset.ocTagsAll).toBe('2');
    expect(list.textContent).toBe(text);
    expect(tagNodes(list)).not.toContain(buttons[0]);
  });

  it('goes when every tag shows', () => {
    const list = tagList();
    const before = list.outerHTML;
    showMoreTagsButton(list, 2, 3);
    showMoreTagsButton(list, 0, 3);
    expect(list.outerHTML).toBe(before);
  });

  it('fills the one panel of the page with each tag of its row once', () => {
    const list = tagList();
    showMoreTagsButton(list, 2, 3);
    list.querySelector('button')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const panels = document.querySelectorAll('.oc-tagpop');
    expect(panels).toHaveLength(1);
    expect([...(panels[0]?.querySelectorAll('a') ?? [])].map((link) => link.textContent)).toEqual(['a', 'b', 'c']);
  });
});
