import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Browser, browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { answerFullScreenMessage, startWindowFullScreen } from './window-full-screen';

type WindowState = NonNullable<Browser.windows.Window['state']>;

/** The fake browser keeps no window state, so these two calls stand in for one window. */
function fakeWindow(state: WindowState): { readonly updates: WindowState[] } {
  const updates: WindowState[] = [];
  vi.spyOn(browser.windows, 'get').mockImplementation(() =>
    Promise.resolve({ id: 7, state, focused: true, alwaysOnTop: false, incognito: false }),
  );
  vi.spyOn(browser.windows, 'update').mockImplementation((_id, { state: next }) => {
    if (next) {
      state = next;
      updates.push(next);
    }
    return Promise.resolve({ id: 7, state, focused: true, alwaysOnTop: false, incognito: false });
  });
  return { updates };
}

describe('answerFullScreenMessage', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
  });

  it('puts the window in full screen and gives back the maximized state on the second toggle', async () => {
    const window = fakeWindow('maximized');
    expect(await answerFullScreenMessage(7, true)).toEqual({ fullScreen: true });
    expect(await answerFullScreenMessage(7, false)).toEqual({ fullScreen: true });
    expect(await answerFullScreenMessage(7, true)).toEqual({ fullScreen: false });
    expect(window.updates).toEqual(['fullscreen', 'maximized']);
  });

  it('reports the state without changing it when not asked to toggle', async () => {
    const window = fakeWindow('normal');
    expect(await answerFullScreenMessage(7, false)).toEqual({ fullScreen: false });
    expect(window.updates).toEqual([]);
  });

  it('leaves a full screen the browser entered on its own for the normal state', async () => {
    const window = fakeWindow('fullscreen');
    expect(await answerFullScreenMessage(7, true)).toEqual({ fullScreen: false });
    expect(window.updates).toEqual(['normal']);
  });

  it('answers the content script with the window of the tab that sent the message', async () => {
    const window = fakeWindow('normal');
    startWindowFullScreen();
    const answer = await new Promise((resolve) => {
      void fakeBrowser.runtime.onMessage.trigger(
        { type: 'oc-full-screen', toggle: true },
        { tab: { windowId: 7 } as Browser.tabs.Tab },
        resolve,
      );
    });
    expect(answer).toEqual({ fullScreen: true });
    expect(window.updates).toEqual(['fullscreen']);
  });
});
