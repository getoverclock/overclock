import { fakeBrowser } from 'wxt/testing/fake-browser';

import { isLiveSubmissionExpired } from './live-poller';
import { canShowFailedTest, type LiveSubmission, liveSubmissionLink } from './live-submissions';
import { STORAGE_KEYS } from './storage-keys';

const NOW = 1_700_000_000_000;

function submission(fields: Partial<LiveSubmission> = {}): LiveSubmission {
  return { id: 250_000_001, key: '1932C', cid: 1932, t: NOW, verdict: '', passed: 0, ...fields };
}

describe('isLiveSubmissionExpired', () => {
  it('keeps accepts for 45 seconds and rejections for 15 minutes', () => {
    const accepted = submission({ verdict: 'OK', doneAt: NOW });
    expect(isLiveSubmissionExpired(accepted, NOW + 45_000)).toBe(false);
    expect(isLiveSubmissionExpired(accepted, NOW + 45_001)).toBe(true);
    const rejected = submission({ verdict: 'WRONG_ANSWER', doneAt: NOW });
    expect(isLiveSubmissionExpired(rejected, NOW + 15 * 60_000)).toBe(false);
    expect(isLiveSubmissionExpired(rejected, NOW + 15 * 60_000 + 1)).toBe(true);
  });

  it('keeps a submission in a long queue for a day', () => {
    expect(isLiveSubmissionExpired(submission(), NOW + 23 * 60 * 60_000)).toBe(false);
    expect(isLiveSubmissionExpired(submission(), NOW + 24 * 60 * 60_000 + 1)).toBe(true);
  });
});

describe('liveSubmissionLink and canShowFailedTest', () => {
  it('links contest and gym submissions', () => {
    expect(liveSubmissionLink(submission())).toBe('/contest/1932/submission/250000001');
    expect(liveSubmissionLink(submission({ cid: 102_001 }))).toBe('/gym/102001/submission/250000001');
    expect(liveSubmissionLink(submission({ base: '/group/abc/contest/5' }))).toBe(
      '/group/abc/contest/5/submission/250000001',
    );
  });

  it('offers the failing test only for one-test rejections outside gyms', () => {
    expect(canShowFailedTest(submission({ verdict: 'TIME_LIMIT_EXCEEDED', doneAt: NOW }))).toBe(true);
    expect(canShowFailedTest(submission({ verdict: 'TIME_LIMIT_EXCEEDED' }))).toBe(false);
    expect(canShowFailedTest(submission({ verdict: 'COMPILATION_ERROR', doneAt: NOW }))).toBe(false);
    expect(canShowFailedTest(submission({ verdict: 'WRONG_ANSWER', doneAt: NOW, cid: 102_001 }))).toBe(false);
    const failed = { verdict: 'WRONG_ANSWER', doneAt: NOW };
    expect(canShowFailedTest(submission({ ...failed, testset: 'PRETESTS' }))).toBe(false);
    expect(canShowFailedTest(submission({ ...failed, roundEndsAt: Date.now() + 60_000 }))).toBe(false);
    expect(canShowFailedTest(submission({ ...failed, roundEndsAt: Date.now() - 1 }))).toBe(true);
  });
});

describe('the poller after the clock was set back', () => {
  const HOUR_MS = 3_600_000;
  let stopPolling: () => void;
  beforeEach(async () => {
    fakeBrowser.reset();
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: (_name: string, ...rest: unknown[]) => Promise.resolve().then(rest.at(-1) as () => unknown),
      },
    });
    await fakeBrowser.storage.local.set({
      [STORAGE_KEYS.liveVerdicts]: { owner: null, subs: { '250000001': submission({ handle: 'me' }) } },
    });
  });
  afterEach(() => {
    stopPolling();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'locks');
    localStorage.clear();
  });

  it.each([
    ['a normal answer', () => Promise.resolve(new Response(JSON.stringify({ status: 'OK', result: [] })))],
    ['a failure', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('asks for the verdict again soon, after %s', async (_name, answer) => {
    const fetchMock = vi.fn(answer);
    vi.stubGlobal('fetch', fetchMock);
    // The queue of the API client must not wait for a call of the test before.
    vi.resetModules();
    const { startLivePoller, stopLivePoller } = await import('./live-poller');
    stopPolling = stopLivePoller;
    await startLivePoller('me');
    await vi.advanceTimersByTimeAsync(4000);
    expect(fetchMock).toHaveBeenCalled();
    vi.setSystemTime(Date.now() - HOUR_MS);
    // The poll that ran during the change ends in this time.
    await vi.advanceTimersByTimeAsync(10_000);
    fetchMock.mockClear();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(fetchMock).toHaveBeenCalled();
  });
});
