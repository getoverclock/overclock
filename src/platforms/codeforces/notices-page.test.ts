import { fakeBrowser } from 'wxt/testing/fake-browser';

import { openNotices, startNoticesOpener } from './notices-page';

describe('the notices', () => {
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
    startNoticesOpener();
  });

  it('open next to the tab that asks', async () => {
    const sent = vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(undefined);
    await openNotices();
    send(sent.mock.calls[0]?.[0], { tab: { id: 7, index: 2 } });
    expect(create.mock.calls).toEqual([
      [{ url: 'chrome-extension://id/THIRD-PARTY-NOTICES.txt', index: 3, openerTabId: 7 }],
    ]);
  });

  it('stay closed for every other message', () => {
    send({ type: 'other' }, { tab: { id: 7, index: 2 } });
    send(null, { tab: { id: 7, index: 2 } });
    send({ type: 'oc-notices-open' }, {});
    expect(create).not.toHaveBeenCalled();
  });
});
