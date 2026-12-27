import { fakeBrowser } from 'wxt/testing/fake-browser';

import { availabilityFrom } from './availability';
import { flagsOnPage, isStoppedOnPage, pageCopyOf, startUnlessPaused, writePageCopy } from './page-start';
import { PAUSE_KEY } from './pause';
import { FLAGS_KEY, type StoredFlags } from './remote-flags';

const HOUR = 3_600_000;

describe('startUnlessPaused', () => {
  const start = vi.fn(() => Promise.resolve());
  const reload = vi.fn();
  let used = false;

  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    start.mockClear();
    reload.mockClear();
    used = false;
    vi.spyOn(location, 'reload').mockImplementation(reload);
    Object.defineProperty(navigator, 'userActivation', {
      configurable: true,
      get: () => ({ hasBeenActive: used, isActive: used }),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('starts at once, before extension storage answers, on a page without a pause', () => {
    void startUnlessPaused(start);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('starts nothing and adds no listener on a paused page', async () => {
    await fakeBrowser.storage.local.set({ [PAUSE_KEY]: { until: null } });
    localStorage.setItem('oc-paused', '1');
    const listen = vi.spyOn(window, 'addEventListener');
    await startUnlessPaused(start);
    expect(start).not.toHaveBeenCalled();
    expect(listen).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('starts late, once, when the pause ended and the copy still says paused', async () => {
    localStorage.setItem('oc-paused', '1');
    await startUnlessPaused(start);
    expect(start).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('oc-paused')).toBeNull();
  });

  it('starts at once when the time in the copy has passed', () => {
    localStorage.setItem('oc-paused', String(Date.now() - 1));
    void startUnlessPaused(start);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('reloads once when the pause was set while no tab of the site was open', async () => {
    const until = Date.now() + HOUR;
    await fakeBrowser.storage.local.set({ [PAUSE_KEY]: { until } });
    await startUnlessPaused(start);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('oc-paused')).toBe(String(until));
    start.mockClear();
    await startUnlessPaused(start);
    expect(start).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload a page the person already used, nor one that cannot keep the copy', async () => {
    await fakeBrowser.storage.local.set({ [PAUSE_KEY]: { until: null } });
    used = true;
    await startUnlessPaused(start);
    used = false;
    localStorage.clear();
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('full');
      },
    });
    await startUnlessPaused(start);
    expect(reload).not.toHaveBeenCalled();
  });

  it('waits for extension storage where the site blocks its own', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });
    expect(isStoppedOnPage()).toBeNull();
    const started = startUnlessPaused(start);
    expect(start).not.toHaveBeenCalled();
    await started;
    expect(start).toHaveBeenCalledTimes(1);
    start.mockClear();
    await fakeBrowser.storage.local.set({ [PAUSE_KEY]: { until: null } });
    await startUnlessPaused(start);
    expect(start).not.toHaveBeenCalled();
  });

  it('leaves the copy in charge when extension storage fails', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'get').mockRejectedValue(new Error('gone'));
    localStorage.setItem('oc-paused', '1');
    await startUnlessPaused(start);
    expect(start).not.toHaveBeenCalled();
    expect(localStorage.getItem('oc-paused')).toBe('1');
  });

  it('reloads a page that Back shows as it was before the pause', () => {
    void startUnlessPaused(start);
    const show = new Event('pageshow');
    Object.defineProperty(show, 'persisted', { value: true });
    window.dispatchEvent(show);
    expect(reload).not.toHaveBeenCalled();
    localStorage.setItem('oc-paused', '1');
    window.dispatchEvent(show);
    expect(reload).toHaveBeenCalled();
  });
});

describe('startUnlessPaused with remote flags', () => {
  const start = vi.fn(() => Promise.resolve());
  const reload = vi.fn();
  const flag = (...off: string[]): Promise<void> =>
    fakeBrowser.storage.local.set({
      [FLAGS_KEY]: { askedAt: 1, file: { notice: '', rules: [{ off, upTo: null }] } } satisfies StoredFlags,
    });

  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    start.mockClear();
    reload.mockClear();
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    vi.spyOn(location, 'reload').mockImplementation(reload);
    Object.defineProperty(navigator, 'userActivation', {
      configurable: true,
      get: () => ({ hasBeenActive: false, isActive: false }),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('reloads once for a flag that came while no tab of the site was open, and never for a known one', async () => {
    await flag('feature:problem-page', 'skin');
    await startUnlessPaused(start);
    expect(reload).toHaveBeenCalledTimes(1);
    expect([...flagsOnPage()]).toEqual(['feature:problem-page', 'skin']);
    await startUnlessPaused(start);
    expect(start).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('runs with a copy of a flag that was lifted, and without it from the next load', async () => {
    localStorage.setItem('oc-flags', 'skin');
    await startUnlessPaused(start);
    expect(reload).not.toHaveBeenCalled();
    expect(localStorage.getItem('oc-flags')).toBeNull();
  });

  it('starts nothing under `all`, also when a pause that ends is set', async () => {
    await flag('all');
    await fakeBrowser.storage.local.set({ [PAUSE_KEY]: { until: Date.now() + HOUR } });
    await startUnlessPaused(start);
    expect(localStorage.getItem('oc-paused')).toBe('1');
    start.mockClear();
    await startUnlessPaused(start);
    expect(start).not.toHaveBeenCalled();
  });

  it('knows no flag in a build without an address, whatever is stored', async () => {
    vi.stubEnv('OC_FLAGS_ADDRESS', '');
    await flag('all', 'skin');
    localStorage.setItem('oc-flags', 'skin');
    expect(flagsOnPage().size).toBe(0);
    await startUnlessPaused(start);
    expect(start).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect(localStorage.getItem('oc-flags')).toBeNull();
  });
});

describe('the copy on the page', () => {
  it('follows extension storage both ways', () => {
    const now = Date.now();
    writePageCopy(pageCopyOf(availabilityFrom({ [PAUSE_KEY]: { until: null } }, now)));
    expect(isStoppedOnPage(now)).toBe(true);
    writePageCopy(pageCopyOf(availabilityFrom({ [PAUSE_KEY]: { until: now + HOUR } }, now)));
    expect(isStoppedOnPage(now)).toBe(true);
    expect(isStoppedOnPage(now + HOUR)).toBe(false);
    writePageCopy(pageCopyOf(availabilityFrom({}, now)));
    expect(isStoppedOnPage(now)).toBe(false);
  });
});
