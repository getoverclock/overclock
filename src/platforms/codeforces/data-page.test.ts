import { fakeBrowser } from 'wxt/testing/fake-browser';

import { startDataPageOpener } from './data-page';

describe('the data page', () => {
  const create = vi.fn(() => Promise.resolve({}));
  const send = (message: unknown, sender: unknown): void => {
    void (fakeBrowser.runtime.onMessage as unknown as { trigger: (...args: unknown[]) => unknown }).trigger(
      message,
      sender,
    );
  };

  beforeEach(() => {
    fakeBrowser.reset();
    create.mockClear();
    Object.assign(fakeBrowser.tabs, { create });
    vi.spyOn(fakeBrowser.runtime, 'getURL').mockImplementation((path) => `chrome-extension://id${path}`);
    startDataPageOpener();
  });

  it('opens next to the tab that asks, and saves the backup only when asked to export', () => {
    const tab = { id: 7, index: 2 };
    send({ type: 'oc-data-page-open', action: 'export' }, { tab });
    send({ type: 'oc-data-page-open', action: 'import' }, { tab });
    send({ type: 'oc-data-page-open', action: 'notifications' }, { tab });
    expect(create.mock.calls).toEqual([
      [{ url: 'chrome-extension://id/popup.html?data=export', index: 3, openerTabId: 7 }],
      [{ url: 'chrome-extension://id/popup.html?data', index: 3, openerTabId: 7 }],
      [{ url: 'chrome-extension://id/popup.html?data=notifications', index: 3, openerTabId: 7 }],
    ]);
  });

  it('ignores every other message', () => {
    send({ type: 'other' }, { tab: { id: 7, index: 2 } });
    send(null, { tab: { id: 7, index: 2 } });
    send({ type: 'oc-data-page-open', action: 'export' }, {});
    expect(create).not.toHaveBeenCalled();
  });
});
