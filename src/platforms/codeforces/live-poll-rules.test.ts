import { isPollingTab, pollerLockAction, pollGapMs, pollRestMs, waitsForOtherPoller } from './live-poll-rules';

const NOW = 1_700_000_000_000;

describe('isPollingTab', () => {
  const base = { owner: { who: 'other', t: NOW }, tabId: 'me' };

  it('lets only the Web Lock holder poll when the browser has Web Locks', () => {
    expect(isPollingTab({ ...base, hasLocks: true, holdsLock: true }, NOW, 7000)).toBe(true);
    expect(isPollingTab({ ...base, hasLocks: true, holdsLock: false, owner: null }, NOW, 7000)).toBe(false);
  });

  it('falls back to the owner record: a fresh owner keeps polling, a stale one is replaced', () => {
    expect(isPollingTab({ ...base, hasLocks: false, holdsLock: false }, NOW + 1000, 7000)).toBe(false);
    expect(isPollingTab({ ...base, hasLocks: false, holdsLock: false }, NOW + 7000, 7000)).toBe(true);
    expect(isPollingTab({ ...base, hasLocks: false, holdsLock: false, owner: null }, NOW, 7000)).toBe(true);
    expect(isPollingTab({ ...base, hasLocks: false, holdsLock: false, owner: { who: 'me', t: NOW } }, NOW, 7000)).toBe(
      true,
    );
  });

  it('replaces an owner from before the clock was set back', () => {
    const owner = { who: 'other', t: NOW + 3_600_000 };
    expect(isPollingTab({ hasLocks: false, holdsLock: false, owner, tabId: 'me' }, NOW, 7000)).toBe(true);
  });
});

describe('pollerLockAction', () => {
  const base = { visible: true, holdsLock: false, hasOpen: true } as const;

  it('takes the lock from another tab when this tab shows up while a submission waits', () => {
    for (const event of ['start', 'visible', 'focus', 'submitted'] as const)
      expect(pollerLockAction({ ...base, event })).toBe('steal');
  });

  it('hands the lock on when the holder goes hidden', () => {
    expect(pollerLockAction({ ...base, holdsLock: true, visible: false, event: 'hidden' })).toBe('release');
  });

  it('does nothing without a waiting submission, while hidden, or while already holding the lock', () => {
    expect(pollerLockAction({ ...base, hasOpen: false, event: 'visible' })).toBe('none');
    expect(pollerLockAction({ ...base, visible: false, event: 'start' })).toBe('none');
    expect(pollerLockAction({ ...base, holdsLock: true, event: 'focus' })).toBe('none');
  });
});

describe('waitsForOtherPoller', () => {
  it('keeps 2.1 s after another tab polled, and never waits for itself', () => {
    expect(waitsForOtherPoller({ who: 'other', t: 10_000 }, 'me', 11_000, 2100)).toBe(true);
    expect(waitsForOtherPoller({ who: 'other', t: 10_000 }, 'me', 12_100, 2100)).toBe(false);
    expect(waitsForOtherPoller({ who: 'me', t: 10_000 }, 'me', 10_500, 2100)).toBe(false);
    expect(waitsForOtherPoller(null, 'me', 10_500, 2100)).toBe(false);
  });

  it('keeps the rest of up to 30 s that another tab stored, but not a time from before the clock was set back', () => {
    expect(waitsForOtherPoller({ who: 'other', t: NOW + 30_000 }, 'me', NOW, 2100)).toBe(true);
    expect(waitsForOtherPoller({ who: 'other', t: NOW + 3_600_000 }, 'me', NOW, 2100)).toBe(false);
  });
});

describe('pollRestMs', () => {
  it('keeps the usual rhythm after a normal answer', () => {
    expect(pollRestMs(400, 0)).toBe(0);
  });

  it('rests as long as a slow answer took, up to 30 seconds', () => {
    expect(pollRestMs(12_000, 0)).toBe(12_000);
    expect(pollRestMs(70_000, 0)).toBe(30_000);
  });

  it('doubles with each failure in a row, up to 30 seconds', () => {
    expect([1, 2, 3, 4, 9].map((failures) => pollRestMs(0, failures))).toEqual([5000, 10_000, 20_000, 30_000, 30_000]);
  });
});

describe('pollGapMs', () => {
  const visible = { hidden: false, page: false };

  it('asks less often the longer the queue is, and never stops', () => {
    expect([0, 1, 5, 30, 600].map((minutes) => pollGapMs(minutes * 60_000, visible))).toEqual([
      2500, 2500, 5000, 15_000, 30_000,
    ]);
  });

  it('keeps 3 seconds in a hidden tab, and 5 for a page', () => {
    expect(pollGapMs(0, { hidden: true, page: false })).toBe(3000);
    expect(pollGapMs(0, { hidden: false, page: true })).toBe(5000);
  });

  it('keeps 15 seconds for a submission that no answer lists', () => {
    expect(pollGapMs(20_000, { ...visible, unlisted: true })).toBe(15_000);
    expect(pollGapMs(5 * 60_000, { ...visible, unlisted: true })).toBe(15_000);
  });
});
