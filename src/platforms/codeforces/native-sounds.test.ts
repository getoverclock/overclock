import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { playSound } from '@/core/sound/sound-player';

import { nativeMomentAt, startNativeSounds } from './native-sounds';

vi.mock('@/core/sound/sound-player', () => ({ playSound: vi.fn() }));

/** happy-dom has no ToggleEvent. */
const toggle = (newState: string): Event => Object.assign(new Event('toggle'), { newState });

const press = (target: Element, button = 0): void => {
  target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button }));
};

describe('native sounds', () => {
  beforeAll(() => {
    startNativeSounds();
  });
  afterEach(() => {
    document.body.replaceChildren();
    vi.mocked(playSound).mockClear();
  });

  it('plays page-turned on pointerdown on a pagination link', () => {
    document.body.innerHTML =
      '<div class="pagination"><ul><li><a class="arrow" href="/problemset/page/2">→</a></li></ul></div>';
    press(document.querySelector('.pagination a')!);
    expect(playSound).toHaveBeenCalledExactlyOnceWith('page-turned');
  });

  it('plays tab-switched for the top bar and the contest menu, and nothing for the right button', () => {
    document.body.innerHTML =
      '<ul class="menu-list main-menu-list"><li><a href="/problemset">Problemset</a></li></ul>' +
      '<div class="second-level-menu"><ul class="second-level-menu-list"><li><a href="/contest/2294/status"><span>Status</span></a></li></ul></div>';
    press(document.querySelector('.main-menu-list a')!);
    press(document.querySelector('.second-level-menu-list span')!);
    press(document.querySelector('.main-menu-list a')!, 2);
    expect(vi.mocked(playSound).mock.calls).toEqual([['tab-switched'], ['tab-switched']]);
  });

  it('plays once for a keyboard click on a link and not again for a pointer click', () => {
    document.body.innerHTML = '<div class="pagination"><a href="/page/3">3</a></div>';
    const link = document.querySelector('a') as Element;
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(playSound).toHaveBeenCalledOnce();
  });

  it('plays nothing for typing in a textarea, even inside a mapped control', () => {
    document.body.innerHTML = '<div class="pagination"><textarea></textarea></div><textarea id="plain"></textarea>';
    for (const field of document.querySelectorAll('textarea')) {
      field.focus();
      field.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a' }));
      field.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'a' }));
      field.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
      field.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
      press(field);
    }
    expect(playSound).not.toHaveBeenCalled();
  });

  it('plays filter-changed for a problem tag and menu-opened for a menu popover', () => {
    document.body.innerHTML =
      '<table class="problems"><tr><td><a class="notice" href="/problemset?tags=dp">dp</a></td></tr></table>' +
      '<div class="oc-menu" popover="auto" role="menu"></div><div popover="auto"></div>';
    press(document.querySelector('a.notice')!);
    const [menu, other] = document.querySelectorAll('[popover]');
    menu!.dispatchEvent(toggle('open'));
    menu!.dispatchEvent(toggle('closed'));
    other!.dispatchEvent(toggle('open'));
    expect(vi.mocked(playSound).mock.calls).toEqual([['filter-changed'], ['menu-opened']]);
  });

  it('maps nothing outside the table', () => {
    document.body.innerHTML = '<a href="/blog/entry/1">A post</a><div contenteditable="true"><a href="#">x</a></div>';
    expect(nativeMomentAt(document.querySelector('a'))).toBeNull();
    expect(nativeMomentAt(document.querySelector('[contenteditable] a'))).toBeNull();
  });
});
