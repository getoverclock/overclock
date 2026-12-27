import { fakeBrowser } from 'wxt/testing/fake-browser';

import { slowSyncStorage } from '@@/tools/test-setup/slow-sync-storage';

import { getSettings, onSavedSettingsChanged, onSettingsChanged, saveSettings, type Settings } from './settings';

/** Listens as a page does and keeps every layout it is told. */
function followLayouts(): Settings['problemLayout'][] {
  const told: Settings['problemLayout'][] = [];
  onSettingsChanged(({ problemLayout }) => told.push(problemLayout));
  return told;
}

describe('saves of one page that overlap', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keep the keys of each other', async () => {
    const storage = slowSyncStorage({ notes: false });
    await Promise.all([
      saveSettings({ theme: 'nord' }),
      saveSettings({ hideTags: true }),
      saveSettings({ readingWidth: 'narrow' }),
    ]);
    expect(storage.saved()).toMatchObject({ theme: 'nord', hideTags: true, readingWidth: 'narrow', notes: false });
  });

  it.each(['as written', 'reversed'] as const)(
    'never tell the older value of a key when their events come late, %s',
    async (order) => {
      const storage = slowSyncStorage({ problemLayout: 'bench' });
      const told = followLayouts();
      await getSettings();
      await Promise.all([saveSettings({ problemLayout: 'column' }), saveSettings({ problemLayout: 'bench' })]);
      expect(storage.events).toHaveLength(2);
      await storage.deliver(order);
      expect(told).not.toContain('column');
      expect(storage.saved()).toMatchObject({ problemLayout: 'bench' });
    },
  );

  it('do not tell the first value when its event comes while the second is being saved', async () => {
    const storage = slowSyncStorage({ problemLayout: 'bench' });
    const told = followLayouts();
    await saveSettings({ problemLayout: 'column' });
    const second = saveSettings({ problemLayout: 'desk' });
    await storage.deliver();
    await second;
    await storage.deliver();
    expect(told).not.toContain('column');
    expect(told.at(-1)).toBe('desk');
  });

  it('are in the settings from the call on, and in the answer of an earlier save', async () => {
    slowSyncStorage({ theme: 'nord' });
    const early = getSettings();
    const first = saveSettings({ problemLayout: 'desk' });
    expect(await early).toMatchObject({ problemLayout: 'desk', theme: 'nord' });
    const second = saveSettings({ hideTags: true });
    expect(await getSettings()).toMatchObject({ problemLayout: 'desk', hideTags: true });
    expect(await first).toMatchObject({ problemLayout: 'desk', hideTags: true });
    await second;
  });

  it('go on after one that failed, which leaves nothing behind', async () => {
    const storage = slowSyncStorage({ theme: 'nord' });
    storage.failNextWrite();
    const failed = expect(saveSettings({ problemLayout: 'desk' })).rejects.toThrow('MAX_WRITE');
    await saveSettings({ hideTags: true });
    await failed;
    expect(storage.saved()).toMatchObject({ hideTags: true, theme: 'nord', problemLayout: 'column' });
    expect(await getSettings()).toMatchObject({ hideTags: true, problemLayout: 'column' });
  });

  it('are taken back from the listeners that heard of them when they fail', async () => {
    const storage = slowSyncStorage({ problemLayout: 'bench' });
    const told = followLayouts();
    await saveSettings({ theme: 'nord' });
    storage.failNextWrite();
    const failed = expect(saveSettings({ problemLayout: 'desk' })).rejects.toThrow('MAX_WRITE');
    storage.writeFromOtherTab({ hideTags: true });
    await storage.deliver();
    await failed;
    await storage.deliver();
    expect(told.at(-1)).toBe('bench');
  });
});

describe('a change from another tab', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('arrives, before and after a save of this page and after a save that changed nothing', async () => {
    const storage = slowSyncStorage();
    const told = followLayouts();
    storage.writeFromOtherTab({ problemLayout: 'desk' });
    await storage.deliver();
    expect(told).toEqual(['desk']);
    await saveSettings({ problemLayout: 'column' });
    await storage.deliver();
    await saveSettings({ problemLayout: 'column' });
    storage.writeFromOtherTab({ problemLayout: 'bench' });
    await storage.deliver();
    expect(told).toEqual(['desk', 'column', 'bench']);
    expect((await getSettings()).problemLayout).toBe('bench');
  });

  it('arrives beside a waiting save of another key', async () => {
    const storage = slowSyncStorage();
    const told = vi.fn();
    onSavedSettingsChanged(told);
    storage.writeFromOtherTab({ problemLayout: 'desk' });
    const save = saveSettings({ hideTags: true });
    await storage.deliver();
    await save;
    await storage.deliver();
    expect(told).toHaveBeenLastCalledWith(expect.objectContaining({ problemLayout: 'desk', hideTags: true }));
    for (const [settings] of told.mock.calls) expect(settings).toMatchObject({ hideTags: true });
  });

  it('does not undo a waiting save of the same key', async () => {
    const storage = slowSyncStorage();
    const told = followLayouts();
    storage.writeFromOtherTab({ problemLayout: 'desk' });
    const save = saveSettings({ problemLayout: 'bench' });
    await storage.deliver();
    await save;
    await storage.deliver();
    expect(told).not.toContain('desk');
    expect(told.at(-1)).toBe('bench');
    expect(storage.saved()).toMatchObject({ problemLayout: 'bench' });
  });

  it('is applied when the waiting save of the same key fails', async () => {
    const storage = slowSyncStorage();
    const told = followLayouts();
    storage.writeFromOtherTab({ problemLayout: 'desk' });
    storage.failNextWrite();
    const failed = expect(saveSettings({ problemLayout: 'bench' })).rejects.toThrow('MAX_WRITE');
    await storage.events.splice(0)[0]?.();
    expect(told).toEqual([]);
    await failed;
    await storage.deliver();
    expect(told).toEqual(['desk']);
  });

  it('wins when it was written after the save of this page, in whatever order the events come', async () => {
    for (const order of ['as written', 'reversed'] as const) {
      fakeBrowser.reset();
      const storage = slowSyncStorage();
      const told = followLayouts();
      await saveSettings({ problemLayout: 'bench' });
      storage.writeFromOtherTab({ problemLayout: 'desk' });
      await storage.deliver(order);
      expect(told.at(-1)).toBe('desk');
      expect((await getSettings()).problemLayout).toBe('desk');
    }
  });
});

it('tells the other listeners when one of them throws', async () => {
  fakeBrowser.reset();
  const logged = vi.spyOn(console, 'error').mockReturnValue(undefined);
  onSettingsChanged(() => {
    throw new Error('broken listener');
  });
  const told = followLayouts();
  await saveSettings({ problemLayout: 'desk' });
  expect(told).toEqual(['desk']);
  expect(logged).toHaveBeenCalledOnce();
  logged.mockRestore();
});
