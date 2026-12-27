import { el } from '@/core/dom/create-element';

import { moveFocusAmongMenuRows } from './bar-menu';

const NAMES = ['Gym', 'Groups', 'Calendar', 'Catalog', 'Help'];

describe('the keys of a bar menu', () => {
  const pageShortcut = vi.fn();
  let menu: HTMLElement;

  beforeEach(() => {
    menu = el(
      'div',
      { role: 'menu' },
      NAMES.map((name) => el('button', { type: 'button', role: 'menuitem' }, name)),
    );
    menu.addEventListener('keydown', (event) => {
      moveFocusAmongMenuRows(menu, event);
    });
    document.body.replaceChildren(menu);
    document.addEventListener('keydown', pageShortcut);
    menu.querySelector('button')?.focus();
  });

  afterEach(() => {
    document.removeEventListener('keydown', pageShortcut);
    pageShortcut.mockClear();
  });

  const press = (key: string, at: number, options: KeyboardEventInit = {}): string | undefined => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
    Object.defineProperty(event, 'timeStamp', { value: at });
    document.activeElement?.dispatchEvent(event);
    return document.activeElement?.textContent;
  };

  it('moves with the arrows and wraps at the ends', () => {
    expect(press('ArrowUp', 0)).toBe('Help');
    expect(press('ArrowDown', 0)).toBe('Gym');
    expect(press('End', 0)).toBe('Help');
    expect(press('Home', 0)).toBe('Gym');
  });

  it('goes to the row that starts with the typed letters, and steps through the rows of one letter', () => {
    expect(press('g', 10_000)).toBe('Groups');
    expect(press('g', 20_000)).toBe('Gym');
    expect(press('c', 30_000)).toBe('Calendar');
    expect(press('a', 30_100)).toBe('Calendar');
    expect(press('t', 30_200)).toBe('Catalog');
  });

  it('keeps a typed letter from the page shortcuts, and lets a shortcut with a modifier through', () => {
    press('h', 40_000);
    expect(pageShortcut).not.toHaveBeenCalled();
    press('k', 50_000, { metaKey: true });
    expect(pageShortcut).toHaveBeenCalledOnce();
  });
});
