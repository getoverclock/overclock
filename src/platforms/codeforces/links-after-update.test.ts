import { ContentScriptContext } from 'wxt/utils/content-script-context';

import { el } from '@/core/dom/create-element';
import { watchExtensionContext } from '@/core/features/extension-context';

import { asideFilterBar } from './skin/adapters/aside-filter-bar';
import { bitmapIcons } from './skin/adapters/bitmap-icons';

/** True when the browser goes on with what the press does by itself, such as following the link. */
const goesOn = (target: Element, press: MouseEventInit = {}, type = 'click'): boolean => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...press });
  target.dispatchEvent(event);
  return !event.defaultPrevented;
};

describe('links and controls of Codeforces after the extension was updated', () => {
  const ownHandler = vi.fn();
  const notice = (): Element | null => document.querySelector('.oc-reload-notice');

  beforeAll(() => {
    const ctx = new ContentScriptContext('test');
    watchExtensionContext(ctx, '.message.written');
    ctx.notifyInvalidated();
  });

  beforeEach(() => {
    notice()?.querySelector<HTMLElement>('.oc-reload-notice-close')?.click();
    document.body.replaceChildren();
    ownHandler.mockClear();
  });

  it.each([
    ['a normal press', {}],
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Shift', { shiftKey: true }],
  ])('follows a tab of our bar: %s', (_, press) => {
    const label = el('span', {}, 'Contests');
    const tab = el('a', { class: 'oc-nav__item', href: '/contests', onclick: ownHandler }, label);
    document.body.append(el('nav', { class: 'oc-nav' }, tab));
    expect(goesOn(label, press)).toBe(true);
    expect(ownHandler).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
  });

  it('leaves a middle click to the browser', () => {
    const tab = el('a', { class: 'oc-nav__item', href: '/contests' });
    document.body.append(tab);
    for (const type of ['pointerdown', 'mousedown', 'auxclick']) expect(goesOn(tab, { button: 1 }, type)).toBe(true);
  });

  it('lets Enter on a link reach the browser', () => {
    const tab = el('a', { class: 'oc-nav__item', href: '/contests' });
    document.body.append(tab);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    tab.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
  });

  it('follows a place on this page, and says to reload for a view that Overclock draws', () => {
    const place = el('a', { class: 'oc-outline__link', href: '#notes' });
    const practice = el('a', { class: 'oc-nav__item', href: '#oc-practice' });
    document.body.append(place, practice);
    expect(goesOn(place)).toBe(true);
    expect(notice()).toBeNull();
    practice.click();
    expect(notice()).not.toBeNull();
    const elsewhere = el('a', { class: 'oc-button', href: '/problemset/problem/4/A#oc-edit' });
    document.body.append(elsewhere);
    expect(goesOn(elsewhere)).toBe(true);
  });

  it('leaves a link of Codeforces inside our element to its own script', () => {
    const theirs = vi.fn();
    const link = el('a', { href: '#' }, el('span', { class: 'oc-ico' }));
    link.addEventListener('click', theirs);
    document.body.append(el('div', { class: 'oc-row-tools' }, link));
    link.querySelector('span')?.click();
    expect(theirs).toHaveBeenCalledOnce();
  });

  it('leaves a button of Codeforces alone when an icon of ours in it is pressed', () => {
    const theirs = vi.fn();
    const button = el('button', { type: 'button' }, el('span', { class: 'oc-mark' }));
    button.addEventListener('click', theirs);
    document.body.append(button);
    button.querySelector('span')?.click();
    expect(theirs).toHaveBeenCalledOnce();
    expect(notice()).toBeNull();
  });

  it('presses the star of Codeforces under our icon', () => {
    const theirs = vi.fn();
    const star = el('img', { class: 'toggle-favourite', src: '/images/icons/star_gray_16.png', title: 'Add' });
    star.addEventListener('click', theirs);
    document.body.append(el('span', {}, star));
    bitmapIcons.adapt(star);
    document.querySelector<HTMLElement>('.oc-ico')?.click();
    expect(theirs).toHaveBeenCalledOnce();
  });

  it('sends the filter form of Codeforces that stands in our bar', () => {
    document.body.innerHTML = `
      <div id="pageContent"><div class="datatable"><table class="status-frame-datatable"></table></div></div>
      <div id="sidebar"><div><form class="status-filter" action="/problemset/status" method="post">
        <div class="status-filter-form-part"><label>Verdict:</label><select name="verdictName">
          <option value="anyVerdict">any verdict</option><option value="OK">Accepted</option></select></div>
        <div><input type="submit" value="Apply"></div></form></div></div>`;
    const form = document.querySelector<HTMLFormElement>('form.status-filter')!;
    asideFilterBar.adapt(form);
    expect(form.closest('.oc-filter-bar')).not.toBeNull();
    const sent = vi.spyOn(form, 'requestSubmit').mockImplementation(() => undefined);
    const chosen = vi.fn();
    const field = form.querySelector('select')!;
    field.addEventListener('change', chosen);
    field.dispatchEvent(new Event('change', { bubbles: true }));
    form.querySelector<HTMLElement>('.oc-filter-bar__apply')?.click();
    expect(chosen).toHaveBeenCalledOnce();
    expect(sent).toHaveBeenCalledOnce();
  });
});
