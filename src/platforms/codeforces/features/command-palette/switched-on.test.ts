import '@@/tools/test-setup/popover-methods';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { saveSettings } from '@/settings/settings';

import { commandPalette } from '.';

describe('the setting "Command palette" switched on while the page is open', () => {
  it('makes the palette answer the button of the bar without a reload', async () => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.storage.local, 'getKeys').mockImplementation(() => Promise.resolve([]));
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ status: 'OK', result: { problems: [], problemStatistics: [] } })),
        ),
      ),
    );
    await saveSettings({ palette: false });
    await commandPalette.start(new URL('https://codeforces.com/contests'));
    emitPageEvent('oc-toggle-palette');
    expect(document.querySelector('dialog.oc-palette[open]')).toBeNull();
    await saveSettings({ palette: true });
    emitPageEvent('oc-toggle-palette');
    await vi.waitFor(() => {
      expect(document.querySelector('dialog.oc-palette[open]')).not.toBeNull();
    });
    emitPageEvent('oc-toggle-palette');
    await saveSettings({ palette: false });
    emitPageEvent('oc-toggle-palette');
    expect(document.querySelector('dialog.oc-palette[open]')).toBeNull();
  });
});
