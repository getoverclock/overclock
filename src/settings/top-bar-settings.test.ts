import { fakeBrowser } from 'wxt/testing/fake-browser';

import { DEFAULT_TOP_BAR } from '@/themes/bar-styles';

import { getSettings, saveSettings } from './settings';

describe('the top bar settings', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('gives settings from before the styles the default bar and keeps the tabs the user arranged', async () => {
    const navTabs = { order: ['/gyms', '/contests'], hidden: ['/help'] };
    await fakeBrowser.storage.sync.set({ settings: { theme: 'overclock-dark', navTabs } });
    const settings = await getSettings();
    expect(settings.topBar).toEqual(DEFAULT_TOP_BAR);
    expect(settings.navTabs).toEqual(navTabs);
  });

  it('repairs a stored choice from a newer or a broken version', async () => {
    await fakeBrowser.storage.sync.set({
      settings: { topBar: { style: 'gone', labels: 'both', sticky: 0, light: 'dawn' } },
    });
    expect((await getSettings()).topBar).toEqual({ ...DEFAULT_TOP_BAR, labels: 'both', light: 'dawn' });
  });

  it('moves the former switch of a synced browser over, and keeps it through the next save', async () => {
    await fakeBrowser.storage.sync.set({ settings: { topBar: { ...DEFAULT_TOP_BAR, sticky: false } } });
    expect((await getSettings()).topBar.sticky).toBe('never');
    await saveSettings({ showUnrated: false });
    const stored = await fakeBrowser.storage.sync.get('settings');
    expect(stored).toMatchObject({ settings: { topBar: { sticky: 'never' } } });
  });

  it('saves a choice without touching the tabs', async () => {
    const navTabs = { order: ['/gyms'], hidden: [] };
    await saveSettings({ navTabs });
    await saveSettings({ topBar: { ...DEFAULT_TOP_BAR, sticky: 'never' } });
    const settings = await getSettings();
    expect(settings.topBar.sticky).toBe('never');
    expect(settings.navTabs).toEqual(navTabs);
  });
});
