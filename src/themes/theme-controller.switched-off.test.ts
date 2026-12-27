import { fakeBrowser } from 'wxt/testing/fake-browser';

import { FLAGS_KEY, type StoredFlags } from '@/core/availability/remote-flags';
import { readCachedZen } from '@/platforms/codeforces/zen-state';
import { saveSettings } from '@/settings/settings';

import { startThemeController } from './theme-controller';

const root = document.documentElement;

describe('first paint while a remote flag switches the look off', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    localStorage.clear();
    delete root.dataset.ocTheme;
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    vi.spyOn(fakeBrowser.runtime.onConnect, 'addListener').mockImplementation(() => undefined);
    await saveSettings({ theme: 'nord' });
    await fakeBrowser.storage.local.set({
      [FLAGS_KEY]: { askedAt: 1, file: { notice: '', rules: [{ off: ['skin'], upTo: null }] } } satisfies StoredFlags,
    });
    localStorage.setItem('oc-theme', 'nord');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('is Classic from the first frame and keeps the copy of the saved theme', async () => {
    localStorage.setItem('oc-flags', 'skin');
    startThemeController(() => '');
    expect(root.dataset.ocTheme).toBeUndefined();
    expect(root.dataset.ocMode).toBe('light');
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(root.dataset.ocTheme).toBeUndefined();
    expect(localStorage.getItem('oc-theme')).toBe('nord');
  });

  it('keeps the copy of the saved theme also when the page did not know the flag yet', async () => {
    startThemeController(() => '');
    expect(root.dataset.ocTheme).toBe('nord');
    await vi.waitFor(() => {
      expect(root.dataset.ocTheme).toBeUndefined();
    });
    expect(localStorage.getItem('oc-theme')).toBe('nord');
  });

  it('has no Zen mode when that setting is switched off', () => {
    localStorage.setItem('oc-zen', '{}');
    expect(readCachedZen()).not.toBeNull();
    localStorage.setItem('oc-flags', 'setting:zenMode');
    expect(readCachedZen()).toBeNull();
  });
});
