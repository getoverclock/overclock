import '@@/tools/test-setup/popover-methods';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { pageScriptEvent } from '@@/tools/test-setup/page-script-event';

import { commandPalette } from './command-palette';
import { practiceView } from './practice-view';

const keyEvent = (key: string): KeyboardEvent => new KeyboardEvent('keydown', { key, bubbles: true });
const press = (key: string, event = keyEvent(key)): void => {
  document.dispatchEvent(event);
};
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

describe('My practice and the shared key map', () => {
  const openView = vi.fn(() => ({ close: vi.fn() }));

  it('opens with g then r, not while typing and not for a page script', async () => {
    fakeBrowser.reset();
    Object.assign(fakeBrowser.storage.local, {
      getKeys: async () => Object.keys(await fakeBrowser.storage.local.get(null)),
    });
    window.ocOpenPracticeView = openView;
    const url = new URL('https://codeforces.com/problemset');
    history.replaceState(null, '', '/problemset');
    void practiceView.start(url);
    await commandPalette.start(url);
    press('g', pageScriptEvent(keyEvent('g')));
    press('r', pageScriptEvent(keyEvent('r')));
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    press('g');
    press('r');
    field.remove();
    press('r');
    await settle();
    expect(openView).not.toHaveBeenCalled();
    press('g');
    press('r');
    await vi.waitFor(() => {
      expect(openView).toHaveBeenCalledOnce();
    });
    expect(location.hash).toBe('#oc-practice');
  });
});
