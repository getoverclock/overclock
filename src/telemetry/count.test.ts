import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';

import { logError } from '@/core/features/error-log';
import { saveSettings } from '@/settings/settings';

import { count, resetCountingForTest, startCounting } from './count';

vi.mock('@/core/features/extension-context', () => ({ isExtensionGone: () => false }));

const sendMessage = vi.spyOn(browser.runtime, 'sendMessage');

beforeEach(async () => {
  vi.useFakeTimers();
  sendMessage.mockReset().mockResolvedValue(undefined);
  await saveSettings({ usageCounts: 'on' });
});

afterEach(() => {
  resetCountingForTest();
  vi.useRealTimers();
});

describe('count', () => {
  it('sends one message for many uses, at most every 30 seconds', async () => {
    const write = vi.spyOn(browser.storage.local, 'set');
    await startCounting({ facts: () => ({ look: 'dark' }) });
    for (let i = 0; i < 120; i++) count('peek.open');
    count('tab.contests');
    expect(sendMessage).not.toHaveBeenCalled();
    vi.advanceTimersByTime(29_999);
    expect(sendMessage).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
      type: 'oc-usage-counts',
      counts: { 'peek.open': 99, 'tab.contests': 1 },
      errors: [],
      facts: { look: 'dark' },
    });
    vi.advanceTimersByTime(120_000);
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(write).not.toHaveBeenCalled();
  });

  it('sends what is left when the page goes away', async () => {
    await startCounting();
    count('key.top');
    window.dispatchEvent(new Event('pagehide'));
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it('keeps a use from before the settings were read', async () => {
    count('key.top');
    await startCounting();
    vi.advanceTimersByTime(30_000);
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it('sends nothing while the counts are off, and drops what waited when they go off', async () => {
    await saveSettings({ usageCounts: 'off' });
    count('key.top');
    await startCounting();
    count('key.top');
    vi.advanceTimersByTime(60_000);
    window.dispatchEvent(new Event('pagehide'));
    expect(sendMessage).not.toHaveBeenCalled();
    await saveSettings({ usageCounts: 'on' });
    count('key.top');
    await saveSettings({ usageCounts: 'off' });
    vi.advanceTimersByTime(60_000);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('counts nothing while the question has no answer, and starts at the yes', async () => {
    await saveSettings({ usageCounts: 'unset' });
    await browser.storage.local.set({ telemetry: { noticeAt: 0 } });
    const dayFacts = vi.fn(() => Promise.resolve({}));
    count('key.top');
    await startCounting({ dayFacts });
    count('key.top');
    vi.advanceTimersByTime(60_000);
    window.dispatchEvent(new Event('pagehide'));
    expect(sendMessage).not.toHaveBeenCalled();
    expect(dayFacts).not.toHaveBeenCalled();
    await browser.storage.local.set({ telemetry: { noticeAt: 5 } });
    count('key.top');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sendMessage).not.toHaveBeenCalled();
    await saveSettings({ usageCounts: 'on' });
    count('peek.open');
    await vi.advanceTimersByTimeAsync(60_000);
    const sent = sendMessage.mock.calls.map(([message]) => message as unknown as { type: string; counts?: object });
    expect(sent.find(({ type }) => type === 'oc-usage-counts')?.counts).toEqual({ 'peek.open': 1 });
    expect(sent.some(({ type }) => type === 'oc-usage-active-day')).toBe(true);
  });

  describe('the active day', () => {
    const dayFacts = vi.fn(() => Promise.resolve({ look: 'light' as const, handle: 'tourist' }));
    const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(10);

    beforeEach(async () => {
      await browser.storage.local.clear();
    });

    it('is told once by a page nobody used a control on, with no count', async () => {
      await startCounting({ dayFacts });
      await settle();
      await saveSettings({ palette: false });
      await settle();
      expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
        type: 'oc-usage-active-day',
        facts: { look: 'light', handle: 'tourist' },
      });
    });

    it('is not told again by later pages of the day', async () => {
      const today = new Date().toISOString().slice(0, 10);
      await browser.storage.local.set({ telemetry: { days: [{ day: today, counts: {} }] } });
      await startCounting({ dayFacts });
      await settle();
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it('is not told while the counts are off', async () => {
      await saveSettings({ usageCounts: 'off' });
      await startCounting({ dayFacts });
      await settle();
      expect(sendMessage).not.toHaveBeenCalled();
    });
  });

  it('batches Overclock errors with the counts and never errors of the page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(browser.runtime, 'getURL').mockReturnValue('chrome-extension://abc/');
    await startCounting();
    const own = new TypeError('no node');
    own.stack = 'TypeError: no node\n    at f (chrome-extension://abc/content-scripts/codeforces.js:1:20)';
    const foreign = new TypeError('site');
    foreign.stack = 'TypeError: site\n    at g (https://codeforces.com/js/main.js:1:20)';
    logError('zen-mode', own);
    logError('zen-mode', own);
    window.dispatchEvent(Object.assign(new Event('error'), { error: own }));
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: foreign }));
    vi.advanceTimersByTime(30_000);
    const at = ['content-scripts/codeforces.js:1:20'];
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
      type: 'oc-usage-counts',
      counts: {},
      errors: [
        { f: 'zen-mode', n: 'TypeError', m: 'no node', at, k: 2 },
        { f: 'unknown', n: 'TypeError', m: 'no node', at, k: 1 },
      ],
      facts: {},
    });
  });
});
