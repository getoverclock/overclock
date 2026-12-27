import { fakeBrowser } from 'wxt/testing/fake-browser';

import { emitPageEvent } from '@/platforms/codeforces/page-events';

import { fullScreen } from '.';

/** Answers `:popover-open` itself: happy-dom has no popover support. */
function showPopover(kind: 'auto' | 'manual', role: string): void {
  const node = document.createElement('div');
  node.setAttribute('popover', kind);
  node.setAttribute('role', role);
  node.textContent = role;
  document.body.append(node);
  const matches = node.matches.bind(node);
  Object.defineProperty(node, 'matches', {
    value: (selector: string) => selector === ':popover-open' || matches(selector),
  });
}

function pressF(): boolean {
  const event = new KeyboardEvent('keydown', { key: 'F', bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('the F shortcut', () => {
  beforeAll(() => {
    void fullScreen.start(new URL('https://codeforces.com/problemset'));
  });

  beforeEach(() => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(undefined);
    document.body.innerHTML = '';
  });

  it('switches full screen while only a hover card and a tooltip show', () => {
    showPopover('manual', 'dialog');
    showPopover('manual', 'tooltip');
    expect(pressF()).toBe(true);
  });

  it('waits while a menu popover is open', () => {
    showPopover('auto', 'menu');
    expect(pressF()).toBe(false);
  });

  it('removes the Zen hint when Zen ends, also while the hint is still being decided', async () => {
    const hint = (): Element | null => document.querySelector('.oc-fs-pill');
    emitPageEvent('oc-zen-toggled', { on: true });
    await vi.waitFor(() => {
      expect(hint()?.textContent).toBe('Press F for full screen');
    });
    emitPageEvent('oc-zen-toggled', { on: false });
    expect(hint()).toBeNull();
    emitPageEvent('oc-zen-toggled', { on: true });
    emitPageEvent('oc-zen-toggled', { on: false });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(hint()).toBeNull();
  });

  it('shows how to leave full screen on Esc at the bottom, and nothing when the pointer goes to the tabs', async () => {
    vi.spyOn(
      matchMedia('(display-mode: fullscreen)').constructor.prototype as MediaQueryList,
      'matches',
      'get',
    ).mockReturnValue(true);
    document.dispatchEvent(new MouseEvent('pointermove', { clientX: 400, clientY: 0, bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelector('.oc-fs-pill')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const pill = document.querySelector<HTMLElement>('.oc-fs-pill');
    expect(pill?.textContent).toContain('Exit full screen');
    expect(pill?.dataset.ocPlace).toBe('bottom');
    vi.restoreAllMocks();
  });

  it('waits while a dialog is open', () => {
    const dialog = document.createElement('dialog');
    dialog.textContent = 'dialog';
    document.body.append(dialog);
    dialog.show();
    expect(pressF()).toBe(false);
  });
});
