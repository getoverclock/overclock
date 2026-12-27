import '@@/tools/test-setup/popover-methods';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { createCommandPalette } from './palette';

// In its own file, because the calls after the first one wait in the queue all tests of a file share.
describe('the first open, with nothing cached', () => {
  it('asks for the problem list before every other list, because calls wait 2 seconds for each other', async () => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    const ask = vi.fn<(url: string) => Promise<Response>>(() =>
      Promise.resolve(new Response(JSON.stringify({ status: 'OK', result: { problems: [], problemStatistics: [] } }))),
    );
    vi.stubGlobal('fetch', ask);
    await createCommandPalette({ kind: 'other' }).show();
    await vi.waitFor(() => {
      expect(ask).toHaveBeenCalled();
    });
    expect(ask.mock.calls[0]?.[0]).toContain('problemset.problems');
  });
});
