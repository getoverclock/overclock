import { fakeBrowser } from 'wxt/testing/fake-browser';

import { writePageCopy } from './page-start';
import { PAUSE_KEY } from './pause';
import { requestPause, startPauseKeeper } from './pause-keeper';
import { FLAGS_KEY, type StoredFlags } from './remote-flags';

const HOUR = 3_600_000;
const PAGES = ['https://codeforces.com/*'];

const savedPause = async (): Promise<unknown> =>
  (await fakeBrowser.storage.local.get<{ pause?: unknown }>(PAUSE_KEY)).pause ?? null;
const ring = (name: string): Promise<unknown> =>
  fakeBrowser.alarms.onAlarm.trigger({ name, scheduledTime: 0, persistAcrossSessions: true });

describe('pause keeper', () => {
  const steps: string[] = [];
  const updateLook = vi.fn(async () => {
    steps.push(`look, paused: ${String(Boolean(await savedPause()))}`);
  });
  const written = vi.fn();
  let titles: string[] = [];

  beforeEach(() => {
    fakeBrowser.reset();
    steps.length = 0;
    titles = [];
    written.mockClear();
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
      host_permissions: PAGES,
      version: '1.0.0',
    } as never);
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([{ id: 7 }, { id: 8 }] as never);
    vi.spyOn(fakeBrowser.tabs, 'reload').mockImplementation(((id: number) => {
      steps.push(`reload ${String(id)}`);
      return Promise.resolve();
    }) as never);
    Object.assign(fakeBrowser.scripting, {
      executeScript: (injection: { target: { tabId: number }; func: unknown; args: unknown[] }) => {
        steps.push(`copy ${String(injection.target.tabId)}`);
        written(injection.func, injection.args[0]);
        // Tab 8 is frozen: it never answers.
        return injection.target.tabId === 8 ? new Promise(() => undefined) : Promise.resolve([]);
      },
    });
    Object.assign(fakeBrowser.action, {
      setTitle: ({ title }: { title: string }) => {
        titles.push(title);
        return Promise.resolve();
      },
    });
    startPauseKeeper(updateLook);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('pauses: saves, takes the look away, tells the open tabs, and only then reloads the one tab', async () => {
    await requestPause('open', 7);
    expect(await savedPause()).toEqual({ until: null });
    expect(steps).toEqual(['look, paused: true', 'copy 7', 'copy 8', 'reload 7']);
    expect(written).toHaveBeenCalledWith(writePageCopy, [
      ['oc-paused', '1'],
      ['oc-flags', null],
    ]);
    expect(titles).toEqual(['Overclock is paused']);
    expect(await fakeBrowser.alarms.get('oc-pause-end')).toBeUndefined();
  });

  it('ends a timed pause with its own alarm and leaves other alarms alone', async () => {
    await requestPause('hours', null);
    const { [PAUSE_KEY]: pause } = await fakeBrowser.storage.local.get<{ pause: { until: number } }>(PAUSE_KEY);
    expect(pause.until - Date.now()).toBeGreaterThan(3 * HOUR - 5000);
    expect((await fakeBrowser.alarms.get('oc-pause-end'))?.scheduledTime).toBe(pause.until);
    expect(steps.some((step) => step.startsWith('reload'))).toBe(false);

    steps.length = 0;
    vi.setSystemTime(pause.until);
    await ring('oc-expired-data');
    expect(steps).toEqual([]);
    await ring('oc-pause-end');
    await vi.waitFor(() => {
      expect(steps).toContain('look, paused: false');
    });
    await vi.waitFor(() => {
      expect(written).toHaveBeenLastCalledWith(writePageCopy, [
        ['oc-paused', null],
        ['oc-flags', null],
      ]);
    });
    expect(titles.at(-1)).toBe('Overclock');
  });

  it('turns Overclock on again, also right after a pause', async () => {
    await Promise.all([requestPause('hours', 7), requestPause(null, 7)]);
    expect(await savedPause()).toBeNull();
    expect(await fakeBrowser.alarms.get('oc-pause-end')).toBeUndefined();
    expect(steps.at(-1)).toBe('reload 7');
    expect(titles.at(-1)).toBe('Overclock');
  });

  it('takes the look away and tells the open tabs when a new flags file comes, and not after each request', async () => {
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
    await requestPause(null, null);
    steps.length = 0;
    const file = { notice: '', rules: [{ off: ['all'], upTo: null }] };
    await fakeBrowser.storage.local.set({ [FLAGS_KEY]: { askedAt: 1, file } satisfies StoredFlags });
    await vi.waitFor(() => {
      expect(written).toHaveBeenLastCalledWith(writePageCopy, [
        ['oc-paused', '1'],
        ['oc-flags', 'all'],
      ]);
      expect(titles.at(-1)).toBe('Overclock is switched off for now');
    });
    expect(steps.some((step) => step.startsWith('reload'))).toBe(false);
    await requestPause(null, null);
    steps.length = 0;
    await fakeBrowser.storage.local.set({ [FLAGS_KEY]: { askedAt: 2, file } satisfies StoredFlags });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(steps).toEqual([]);
    vi.unstubAllEnvs();
  });

  it('removes a pause that ended while the browser was closed', async () => {
    await fakeBrowser.storage.local.set({ [PAUSE_KEY]: { until: Date.now() - 1 } });
    await fakeBrowser.runtime.onStartup.trigger();
    await vi.waitFor(async () => {
      expect(await savedPause()).toBeNull();
    });
  });
});
