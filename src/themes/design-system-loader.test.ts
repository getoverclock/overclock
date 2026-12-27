import { fakeBrowser } from 'wxt/testing/fake-browser';

import { PAUSE_KEY } from '@/core/availability/pause';
import { saveSettings } from '@/settings/settings';

import { startDesignSystemLoader } from './design-system-loader';

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 10));

describe('design system loader', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('registers the skin once when two settings changes come in a row', async () => {
    const registered = new Set<string>();
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
      manifest_version: 3,
      name: 'Overclock',
      version: '0.1.0',
      content_scripts: [{ matches: ['https://codeforces.com/*'] }],
    });
    vi.spyOn(fakeBrowser.scripting, 'getRegisteredContentScripts').mockImplementation(async (filter) => {
      const found = [...registered].filter((id) => filter?.ids?.includes(id)).map((id) => ({ id }));
      await settle();
      return found;
    });
    const register = vi.spyOn(fakeBrowser.scripting, 'registerContentScripts').mockImplementation(async (scripts) => {
      await Promise.resolve();
      for (const { id } of scripts) {
        if (registered.has(id)) throw new Error(`Duplicate script ID '${id}'`);
        registered.add(id);
      }
    });
    const update = vi.spyOn(fakeBrowser.scripting, 'updateContentScripts').mockResolvedValue(undefined);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    startDesignSystemLoader();
    await saveSettings({ theme: 'nord' });
    await saveSettings({ designSystem: 'rail' });
    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledTimes(1);
    });

    expect(register).toHaveBeenCalledTimes(1);
    expect(logged).not.toHaveBeenCalled();
  });

  it('takes the skin away while Overclock is paused and registers it again after', async () => {
    let registered = true;
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
      manifest_version: 3,
      name: 'Overclock',
      version: '0.1.0',
      content_scripts: [{ matches: ['https://codeforces.com/*'] }],
    });
    vi.spyOn(fakeBrowser.scripting, 'getRegisteredContentScripts').mockImplementation(() =>
      Promise.resolve(registered ? [{ id: 'oc-skin' }] : []),
    );
    vi.spyOn(fakeBrowser.scripting, 'unregisterContentScripts').mockImplementation(() => {
      registered = false;
      return Promise.resolve();
    });
    vi.spyOn(fakeBrowser.scripting, 'registerContentScripts').mockImplementation(() => {
      registered = true;
      return Promise.resolve();
    });
    vi.spyOn(fakeBrowser.scripting, 'updateContentScripts').mockResolvedValue(undefined);
    await saveSettings({ theme: 'nord' });
    const update = startDesignSystemLoader();
    await fakeBrowser.storage.local.set({ [PAUSE_KEY]: { until: null } });
    await update();
    expect(registered).toBe(false);
    await saveSettings({ theme: 'overclock-dark' });
    await update();
    expect(registered).toBe(false);
    await fakeBrowser.storage.local.remove(PAUSE_KEY);
    await update();
    expect(registered).toBe(true);
  });

  it('registers the skin on every Codeforces page when the profile-only script comes first in the manifest', async () => {
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
      manifest_version: 3,
      name: 'Overclock',
      version: '0.1.0',
      content_scripts: [
        { matches: ['https://codeforces.com/profile/*'], js: ['content-scripts/codeforces-rating-graph.js'] },
        { matches: ['https://codeforces.com/*'], js: ['content-scripts/codeforces.js'] },
      ],
    });
    vi.spyOn(fakeBrowser.scripting, 'getRegisteredContentScripts').mockImplementation(() => Promise.resolve([]));
    const register = vi.spyOn(fakeBrowser.scripting, 'registerContentScripts').mockResolvedValue(undefined);

    startDesignSystemLoader();
    await saveSettings({ theme: 'nord' });
    await vi.waitFor(() => {
      expect(register).toHaveBeenCalledTimes(1);
    });

    expect(register.mock.calls[0]?.[0][0]?.matches).toContain('https://codeforces.com/*');
  });
});
