import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';

import { el } from '@/core/dom/create-element';
import { letKeyWorkAlone, watchExtensionContext } from '@/core/features/extension-context';

import { attachBarMenu } from './ui/bar-menu';

const press = (target: Element, key: string): boolean =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const isOff = (control: Element): boolean =>
  control.hasAttribute('data-oc-off') &&
  control.classList.contains('oc-off') &&
  control.getAttribute('aria-disabled') === 'true';
/** Lets the observer of new controls run. */
const drawn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

describe('our controls after the extension was updated', () => {
  const { id } = fakeBrowser.runtime;
  const handler = vi.fn();
  const notice = (): HTMLElement | null => document.querySelector('.oc-reload-notice');
  const save = el('button', { class: 'oc-button', onclick: handler }, 'Save');
  const copy = el('button', { class: 'oc-button', 'data-oc-works-alone': '', onclick: handler }, 'Copy');
  const profile = el('a', { class: 'oc-button', href: '/profile/me' }, 'Profile');
  const practice = el('a', { class: 'oc-button', href: '#oc-practice' }, 'My practice');
  const field = el('input', { class: 'oc-input', type: 'text', value: 'half a word' });
  const list = el('select', { class: 'oc-input' }, el('option', {}, 'a'));
  const hideSolved = el('input', { class: 'oc-box', type: 'checkbox', 'data-oc-works-alone': 'false' });
  const nativeSend = el('input', { type: 'submit' });
  const nativeTrust = el('input', { class: 'trust-user-form-checkbox', type: 'checkbox' });
  const ownInSiteBox = el('button', { type: 'button' }, 'Follow');
  const nativeLanguage = el('select', { name: 'programTypeId' });
  const ownInSiteForm = el('button', { type: 'button' }, 'Language');
  const nativeButton = el('button', { type: 'button' }, 'Codeforces');

  beforeAll(() => {
    document.body.append(
      ...[save, copy, profile, practice, field, list, nativeButton],
      el('form', { action: '/problemset', 'data-oc-works-alone': '' }, hideSolved),
      el('div', { class: 'oc-native-submit' }, el('form', { action: '/submit' }, nativeSend)),
      el('div', { class: 'roundbox oc-native-userbox' }, [
        nativeTrust,
        el('div', { class: 'oc-pc-tools' }, ownInSiteBox),
      ]),
      el(
        'form',
        { action: '/problemset/submit' },
        el('span', { class: 'oc-lang-picker' }, [nativeLanguage, ownInSiteForm]),
      ),
    );
    const ctx = new ContentScriptContext('test');
    watchExtensionContext(ctx, '.message.written');
    letKeyWorkAlone('z');
    ctx.notifyInvalidated();
  });

  afterAll(() => {
    Object.assign(fakeBrowser.runtime, { id });
  });

  beforeEach(() => {
    handler.mockClear();
    notice()?.querySelector<HTMLElement>('.oc-reload-notice-close')?.click();
  });

  it('switches off what needs the extension, and nothing else', () => {
    expect([save, practice, field, list, hideSolved].map(isOff)).toEqual([true, true, true, true, true]);
    expect([copy, profile, nativeSend, nativeButton].map(isOff)).toEqual([false, false, false, false]);
    expect([nativeSend, nativeButton].some((control) => control.classList.contains('oc-off'))).toBe(false);
  });

  it('leaves a control of the site alone in a box of the site with a class of ours, and in a part of ours', () => {
    expect([nativeTrust, nativeLanguage].map(isOff)).toEqual([false, false]);
    expect([nativeTrust, nativeLanguage].some(({ className }) => className.includes('oc-off'))).toBe(false);
    expect([ownInSiteBox, ownInSiteForm].map(isOff)).toEqual([true, true]);
    nativeTrust.click();
    expect(nativeTrust.checked).toBe(true);
  });

  it('says why a switched off control does nothing', () => {
    save.click();
    expect(handler).not.toHaveBeenCalled();
    expect(notice()?.textContent).toContain('Reload the page');
  });

  it('leaves the text in a field, for reading and copying', () => {
    expect(field.readOnly).toBe(true);
    expect(field.value).toBe('half a word');
  });

  it('opens no list whose choice would do nothing', () => {
    expect(list.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false);
    expect(press(list, 'ArrowDown')).toBe(false);
    expect(press(list, 'Tab')).toBe(true);
  });

  it('switches off a control that is drawn later, and on again one that can work alone since', async () => {
    const later = el('button', { class: 'oc-button' }, 'Later');
    document.body.append(el('div', { class: 'oc-panel' }, later));
    await drawn();
    expect(isOff(later)).toBe(true);
    later.setAttribute('data-oc-works-alone', '');
    await drawn();
    expect(isOff(later)).toBe(false);
    expect(later.hasAttribute('aria-disabled')).toBe(false);
  });

  it('opens a menu of the bar: its links work, its other rows are off, and the arrow keys move', async () => {
    const button = el('button', { class: 'oc-account', type: 'button', 'data-oc-works-alone': '' });
    document.body.append(el('header', { class: 'oc-bar' }, button));
    const blog = el('a', { class: 'oc-barmenu__item', role: 'menuitem', href: '/blog/me' });
    const settings = el('button', { class: 'oc-barmenu__item', role: 'menuitem' });
    const menu = attachBarMenu(button, () => [blog, settings]);
    menu.replaceChildren(blog, settings);
    await drawn();
    expect([button, blog, settings].map(isOff)).toEqual([false, false, true]);
    blog.focus();
    press(blog, 'ArrowDown');
    expect(document.activeElement).toBe(settings);
  });

  // Chrome tells the page only the host of a press in a shadow root.
  it('switches off a control in a shadow root by its host, and lets a layer work that needs only the page', async () => {
    const card = el('div', { class: 'oc-pc-relive', 'data-oc-holds-control': '', onclick: handler });
    const scene = el('div', { onclick: handler });
    document.body.append(card, el('dialog', { class: 'oc-rank-up', 'data-oc-works-alone': 'rank-up-moment' }, scene));
    await drawn();
    expect(isOff(card)).toBe(true);
    card.click();
    expect(handler).not.toHaveBeenCalled();
    expect(notice()).not.toBeNull();
    scene.click();
    expect(handler).toHaveBeenCalledOnce();
  });

  it('lets a key reach a control of the site, and a shortcut that needs only the page', () => {
    const seen: string[] = [];
    const listen = ({ key }: KeyboardEvent): void => void seen.push(key);
    document.addEventListener('keydown', listen);
    press(nativeButton, 'Enter');
    press(document.body, 'z');
    press(document.body, 'n');
    press(save, 'Enter');
    document.removeEventListener('keydown', listen);
    expect(seen).toEqual(['Enter', 'z']);
  });
});
