import { fakeBrowser } from 'wxt/testing/fake-browser';

import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { saveSettings } from '@/settings/settings';

import { startVerdictSignals } from './background-signals';

describe('the toolbar icon', () => {
  it('is grey and says off while Overclock is paused, also with verdicts on the badge switched off, and goes when it is on again', async () => {
    fakeBrowser.reset();
    let badge = '';
    let icons: Record<string, string> = {};
    Object.assign(fakeBrowser.action, {
      setIcon: ({ path }: { path: Record<string, string> }) => {
        icons = path;
        return Promise.resolve();
      },
      setBadgeText: ({ text }: { text: string }) => {
        badge = text;
        return Promise.resolve();
      },
      setBadgeBackgroundColor: () => Promise.resolve(),
      setBadgeTextColor: () => Promise.resolve(),
    });
    Object.assign(fakeBrowser.permissions.onAdded, { addListener: () => undefined });
    await saveSettings({ toolbarBadge: false });
    startVerdictSignals(['https://codeforces.com/*']);
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.pause]: { until: null } });
    await vi.waitFor(() => {
      expect(badge).toBe('off');
    });
    expect(icons).toEqual({ 16: '/icon/paused-16.png', 32: '/icon/paused-32.png' });
    await fakeBrowser.storage.local.remove(STORAGE_KEYS.pause);
    await vi.waitFor(() => {
      expect(badge).toBe('');
    });
    expect(icons).toEqual({ 16: '/icon/16.png', 24: '/icon/24.png', 32: '/icon/32.png' });
  });
});
