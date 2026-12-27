import { browser } from 'wxt/browser';

/** Asks the background for the window's full screen state, and with `toggle` to switch it first. */
export interface FullScreenMessage {
  readonly type: 'oc-full-screen';
  readonly toggle: boolean;
}

export interface FullScreenAnswer {
  readonly fullScreen: boolean;
}

const stateBeforeFullScreenKey = (windowId: number): string => `stateBeforeFullScreen:${String(windowId)}`;

/**
 * The browser window's full screen, which lasts across page loads, unlike an element's full screen. Leaving it gives
 * the window back the state it had before. Needs no manifest permission.
 */
export async function answerFullScreenMessage(windowId: number, toggle: boolean): Promise<FullScreenAnswer> {
  const { state } = await browser.windows.get(windowId);
  const fullScreen = state === 'fullscreen';
  if (!toggle) return { fullScreen };
  const key = stateBeforeFullScreenKey(windowId);
  if (fullScreen) {
    const before = (await browser.storage.session.get<Record<string, string | undefined>>(key))[key];
    await browser.windows.update(windowId, { state: before === 'maximized' ? 'maximized' : 'normal' });
    await browser.storage.session.remove(key);
    return { fullScreen: false };
  }
  await browser.storage.session.set({ [key]: state });
  await browser.windows.update(windowId, { state: 'fullscreen' });
  return { fullScreen: true };
}

/** Background side: answers {@link FullScreenMessage} for the window of the tab that sent it. */
export function startWindowFullScreen(): void {
  browser.runtime.onMessage.addListener(
    (message: Partial<FullScreenMessage> | null, sender, sendResponse: (answer: FullScreenAnswer) => void) => {
      const windowId = sender.tab?.windowId;
      if (message?.type !== 'oc-full-screen' || windowId === undefined) return undefined;
      void answerFullScreenMessage(windowId, message.toggle === true).then(sendResponse, () => {
        sendResponse({ fullScreen: false });
      });
      return true;
    },
  );
}
