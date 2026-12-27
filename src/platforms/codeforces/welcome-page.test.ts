import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { saveSettings } from '@/settings/settings';

import { startWelcomePage } from './welcome-page';

const create = vi.spyOn(browser.tabs, 'create');
const getAll = vi.spyOn(browser.windows, 'getAll');

type Installed = Parameters<Parameters<typeof browser.runtime.onInstalled.addListener>[0]>[0];
async function installed(reason: string, previousVersion?: string): Promise<void> {
  await fakeBrowser.runtime.onInstalled.trigger({ reason, previousVersion } as Installed);
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  fakeBrowser.reset();
  create.mockReset().mockResolvedValue({} as never);
  getAll.mockReset().mockResolvedValue([{ id: 1 }, { id: 2 }] as never);
  startWelcomePage();
});

describe('the welcome page', () => {
  it('opens once, after the first install', async () => {
    await installed('install');
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0]?.[0]?.url).toMatch(/\/welcome\.html$/);
  });

  it('waits for the first window when Chrome has none yet, and still opens once', async () => {
    getAll.mockResolvedValue([] as never);
    await installed('install');
    expect(create).not.toHaveBeenCalled();
    await fakeBrowser.windows.onCreated.trigger({ id: 1 } as never);
    await fakeBrowser.windows.onCreated.trigger({ id: 2 } as never);
    expect(create).toHaveBeenCalledOnce();
  });

  it.each([
    ['an update of Overclock', 'update', '1.0.0'],
    ['a reload of an unpacked build', 'update', '1.0.1'],
    ['an update of Chrome', 'chrome_update', undefined],
    ['an update of a shared module', 'shared_module_update', undefined],
  ])('stays closed after %s', async (_name, reason, previous) => {
    await installed(reason, previous);
    expect(create).not.toHaveBeenCalled();
  });

  it('stays closed after a reload of an unpacked build with settings', async () => {
    await saveSettings({ theme: 'nord' });
    await installed('update', '1.0.1');
    expect(create).not.toHaveBeenCalled();
  });

  it('stays closed on a second computer that already has the synced settings', async () => {
    await browser.storage.sync.set({ settings: { hideTags: true } });
    await installed('install');
    expect(create).not.toHaveBeenCalled();
  });
});
