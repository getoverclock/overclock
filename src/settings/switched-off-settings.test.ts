import { fakeBrowser } from 'wxt/testing/fake-browser';

import { FLAGS_KEY, type StoredFlags } from '@/core/availability/remote-flags';

import { getSavedSettings, getSettings, onSettingsChanged, saveSettings, switchedOffParts } from './settings';

const flag = (...off: string[]): Promise<void> =>
  fakeBrowser.storage.local.set({
    [FLAGS_KEY]: { askedAt: 1, file: { notice: '', rules: [{ off, upTo: null }] } } satisfies StoredFlags,
  });
const stored = async (): Promise<Record<string, unknown> | undefined> =>
  (await fakeBrowser.storage.sync.get<{ settings?: Record<string, unknown> }>('settings')).settings;

describe('settings that a remote flag switched off', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('read as off, and as they were saved for the controls', async () => {
    await saveSettings({ inlineSubmit: true, theme: 'nord' });
    await flag('setting:inlineSubmit');
    expect(await getSettings()).toMatchObject({ inlineSubmit: false, quickLinks: true, theme: 'nord' });
    expect((await getSavedSettings()).inlineSubmit).toBe(true);
    expect([...switchedOffParts()]).toEqual(['setting:inlineSubmit']);
  });

  it('stay as the page knows them after an update of Overclock, and a save says that it failed', async () => {
    await saveSettings({ inlineSubmit: true, theme: 'nord' });
    await flag('setting:inlineSubmit');
    await getSettings();
    const { runtime, storage } = fakeBrowser;
    const { id } = runtime;
    Object.assign(fakeBrowser, { storage: undefined });
    Object.assign(runtime, { id: undefined });
    try {
      expect(await getSettings()).toMatchObject({ inlineSubmit: false, theme: 'nord' });
      expect(onSettingsChanged(vi.fn())).not.toThrow();
      await expect(saveSettings({ theme: 'dracula' })).rejects.toThrow();
      expect((await getSettings()).theme).toBe('nord');
    } finally {
      Object.assign(fakeBrowser, { storage });
      Object.assign(runtime, { id });
    }
  });

  it('are never saved as off by a save of another setting, and come back when the flag is lifted', async () => {
    await saveSettings({ inlineSubmit: true });
    await flag('setting:inlineSubmit', 'skin');
    await getSettings();
    await saveSettings({ theme: 'nord' });
    expect(await stored()).toMatchObject({ inlineSubmit: true, theme: 'nord' });
    expect(await getSettings()).toMatchObject({ inlineSubmit: false, theme: 'classic' });
    await flag();
    expect(await getSettings()).toMatchObject({ inlineSubmit: true, theme: 'nord' });
  });

  it('reach the listeners as off', async () => {
    await flag('setting:quickLinks');
    const listener = vi.fn();
    const stop = onSettingsChanged(listener);
    await getSettings();
    await saveSettings({ notes: false });
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ quickLinks: false, notes: false }));
    stop();
  });

  it('do not bring back an older choice when they are slow to read', async () => {
    await saveSettings({ theme: 'nord' });
    await flag('setting:quickLinks');
    const flagsRead = Promise.withResolvers<undefined>();
    const read = fakeBrowser.storage.local.get.bind(fakeBrowser.storage.local);
    vi.spyOn(fakeBrowser.storage.local, 'get').mockImplementation((async (keys: string) => {
      await flagsRead.promise;
      return read(keys);
    }) as never);
    const early = getSettings();
    await saveSettings({ theme: 'lava' });
    flagsRead.resolve(undefined);
    expect(await early).toMatchObject({ theme: 'lava', quickLinks: false });
  });

  it('are none in a build without an address, and nothing more is read there', async () => {
    vi.stubEnv('OC_FLAGS_ADDRESS', '');
    await flag('setting:inlineSubmit', 'skin');
    const read = vi.spyOn(fakeBrowser.storage.local, 'get');
    expect((await getSettings()).inlineSubmit).toBe(true);
    expect(read).not.toHaveBeenCalled();
  });
});
