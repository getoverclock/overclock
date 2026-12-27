import { describe, expect, it } from 'vitest';

import { consentMode, isNoticeDue, isSwitchedOn, mayCount, maySend } from './consent';

const HOUR = 3_600_000;
const NOW = Date.parse('2027-03-10T15:00:00Z');

describe('consentMode', () => {
  it.each([
    ...['Europe/Berlin', 'Europe/Oslo', 'Atlantic/Reykjavik', 'Africa/Ceuta', 'Asia/Nicosia', 'Indian/Reunion'],
    ...['Europe/London', 'Europe/Jersey', 'Europe/Guernsey', 'Europe/Isle_of_Man', 'Europe/Gibraltar'],
  ])('asks first in %s in both modes', (zone) => {
    expect(consentMode(zone)).toBe('ask');
    expect(consentMode(zone, 'notice')).toBe('ask');
  });

  it.each(['Asia/Kolkata', 'America/New_York', 'Europe/Zurich', 'Europe/Moscow', 'UTC'])(
    'asks first in %s too, as the store wants',
    (zone) => {
      expect(consentMode(zone)).toBe('ask');
      expect(consentMode(zone, 'notice')).toBe('notice');
    },
  );
});

describe('mayCount and maySend', () => {
  it('off counts and sends nothing', () => {
    expect(mayCount('off', 'notice', 1)).toBe(false);
    expect(maySend('off', 'notice', 1, NOW)).toBe(false);
  });

  it('counts nothing in notice mode before the notice was shown, though the switch is on', () => {
    expect(isSwitchedOn('unset', 'notice')).toBe(true);
    expect(mayCount('unset', 'notice', 0)).toBe(false);
    expect(mayCount('unset', 'notice', NOW)).toBe(true);
  });

  it('counts nothing before a yes in ask mode', () => {
    expect(isSwitchedOn('unset', 'ask')).toBe(false);
    expect(mayCount('unset', 'ask', 1)).toBe(false);
    expect(maySend('unset', 'ask', 1, NOW)).toBe(false);
    expect(mayCount('on', 'ask', 0)).toBe(true);
  });

  it('sends nothing in the first 24 hours after the notice, whatever the answer and the UTC day', () => {
    // 23:50 UTC is 15:50 in California: a rule about the UTC day would end 10 minutes later.
    const shown = Date.parse('2027-03-09T23:50:00Z');
    for (const [usage, mode] of [
      ['unset', 'notice'],
      ['on', 'notice'],
      ['on', 'ask'],
    ] as const) {
      expect(maySend(usage, mode, shown, shown + 11 * 60_000)).toBe(false);
      expect(maySend(usage, mode, shown, shown + 24 * HOUR - 1)).toBe(false);
      expect(maySend(usage, mode, shown, shown + 24 * HOUR)).toBe(true);
    }
  });

  it('sends nothing before the 24 hours have started', () => {
    expect(maySend('unset', 'notice', 0, NOW)).toBe(false);
    expect(maySend('on', 'ask', 0, NOW)).toBe(false);
  });
});

describe('isNoticeDue', () => {
  const never = { noticeAt: 0, noticeDays: [] };
  const asked = (...noticeDays: string[]) => ({ noticeAt: 0, noticeDays });

  it('shows the notice again until an answer, for at most 3 days from its first showing', () => {
    const shown = { noticeAt: NOW, noticeDays: ['2027-03-10'] };
    expect(isNoticeDue('unset', 'notice', never, NOW)).toBe(true);
    expect(isNoticeDue('unset', 'notice', shown, NOW + HOUR)).toBe(true);
    expect(isNoticeDue('unset', 'notice', shown, NOW + 72 * HOUR - 1)).toBe(true);
    expect(isNoticeDue('unset', 'notice', shown, NOW + 72 * HOUR)).toBe(false);
    expect(mayCount('unset', 'notice', shown.noticeAt)).toBe(true);
  });

  it('asks an unanswered question on two later days, a week apart, then never', () => {
    expect(isNoticeDue('unset', 'ask', never, NOW)).toBe(true);
    expect(isNoticeDue('unset', 'ask', asked('2027-03-04'), NOW)).toBe(false);
    expect(isNoticeDue('unset', 'ask', asked('2027-03-03'), NOW)).toBe(true);
    expect(isNoticeDue('unset', 'ask', asked('2027-02-01', '2027-02-08'), NOW)).toBe(true);
    expect(isNoticeDue('unset', 'ask', asked('2027-02-01', '2027-02-08', '2027-02-15'), NOW)).toBe(false);
  });

  it('never asks after an answer', () => {
    expect(isNoticeDue('on', 'ask', never, NOW)).toBe(false);
    expect(isNoticeDue('off', 'notice', never, NOW)).toBe(false);
  });
});
