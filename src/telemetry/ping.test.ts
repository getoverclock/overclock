import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';

import { COUNTERS, FLAGS } from './counters';
import { agreed, NO_OVER_TIME } from './over-time';
import { buildPing, buildPopupReport, type PingFacts } from './ping';
import {
  addCounts,
  afterPopupSent,
  afterSent,
  isPingDue,
  nextPingAt,
  popupCountsFor,
  readState,
  type TelemetryState,
} from './state';

vi.stubEnv('OC_HANDLE_QUESTION', 'true');

const facts = (settings: Partial<Settings> = {}, notificationsAllowed = true): PingFacts => ({
  settings: { ...DEFAULT_SETTINGS, ...settings },
  extensionVersion: '0.1.0',
  userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.7559.60 Safari/537.36',
  notificationsAllowed,
});

function stateWith(patch: Partial<TelemetryState> = {}): TelemetryState {
  return readState({ installDay: '2027-02-01', noticeDays: ['2027-02-01'], ...patch }, '2027-02-01');
}

describe('counter list', () => {
  it('has the 53 counters and 12 flags of the spec, in the shape the server accepts', () => {
    expect(COUNTERS).toHaveLength(53);
    expect(new Set(COUNTERS).size).toBe(53);
    expect(Object.keys(FLAGS)).toHaveLength(12);
    for (const name of [...COUNTERS, ...Object.keys(FLAGS)]) {
      expect(name).toMatch(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/);
      expect(name.length).toBeLessThanOrEqual(32);
    }
  });
});

describe('buildPing', () => {
  it('has exactly the fields of the spec', () => {
    const state = addCounts(stateWith(), '2027-02-02', { 'tab.contests': 2 }, { look: 'dark', band: '1600_1899' });
    expect(buildPing(state, '2027-02-03', facts({ theme: 'nord', hideTags: true }))).toEqual({
      v: 1,
      ext: '0.1.0',
      chrome: 144,
      look: 'dark',
      theme: 'nord',
      band: '1600_1899',
      iw: '2027-W05',
      new: 1,
      fw: 1,
      fm: 1,
      c: { 'tab.contests': 2 },
      s: expect.arrayContaining(['on.hide_tags', 'on.notifications']) as string[],
      e: [],
    });
  });

  it('never carries an id, a consent version or a handle', () => {
    const ping = buildPing(stateWith(), '2027-02-03', facts());
    for (const field of ['id', 'cv', 'h']) expect(ping).not.toHaveProperty(field);
  });

  it('hides the name of a user theme', () => {
    expect(buildPing(stateWith(), '2027-02-03', facts({ theme: 'user-my-secret-name' })).theme).toBe('user');
    expect(buildPing(stateWith(), '2027-02-03', facts({ theme: 'classic' })).theme).toBe('classic');
  });

  it('names notifications only when the browser allows them', () => {
    expect(buildPing(stateWith(), '2027-02-03', facts({}, false)).s).not.toContain('on.notifications');
  });

  it('carries the last day with activity before the ping day, not today', () => {
    let state = addCounts(stateWith(), '2027-02-02', { 'peek.open': 1 }, {});
    state = addCounts(state, '2027-02-05', { 'peek.open': 7 }, {});
    expect(buildPing(state, '2027-02-05', facts()).c).toEqual({ 'peek.open': 1 });
    expect(buildPing(state, '2027-02-06', facts()).c).toEqual({ 'peek.open': 7 });
  });
});

describe('whose counts a ping names', () => {
  const alice = agreed(NO_OVER_TIME, 'alice');
  const named = (state: TelemetryState): string | undefined => {
    const { id, h } = buildPing(state, '2027-02-04', facts());
    expect(id === undefined).toBe(h === undefined);
    return h;
  };
  const use = { 'peek.open': 1 } as const;

  it('names the handle only when it made every count after its yes', () => {
    const own = addCounts(stateWith({ overTime: alice }), '2027-02-03', use, { handle: 'alice' });
    expect(named(own)).toBe('alice');
    const before = addCounts(stateWith(), '2027-02-03', use, { handle: 'alice' });
    expect(named({ ...before, overTime: agreed(before.overTime, 'alice') })).toBeUndefined();
  });

  it.each(['bob', ''])('does not name it when "%s" made some of the counts, on that day or an earlier one', (other) => {
    const start = stateWith({ overTime: alice });
    const sameDay = addCounts(addCounts(start, '2027-02-03', use, { handle: other }), '2027-02-03', use, {
      handle: 'alice',
    });
    expect(named(sameDay)).toBeUndefined();
    let earlier = addCounts(start, '2027-02-01', use, { handle: other });
    earlier = addCounts(earlier, '2027-02-02', use, { handle: 'alice' });
    earlier = addCounts(earlier, '2027-02-04', {}, { handle: 'alice' });
    expect(earlier.overTime.signedIn).toBe('alice');
    expect(named(earlier)).toBeUndefined();
    expect(JSON.stringify(earlier)).not.toContain('bob');
  });

  it('keeps use of the popup out of the report with the number, and leaves the rest of it whole', () => {
    const page = addCounts(stateWith({ overTime: alice }), '2027-02-03', use, { handle: 'alice', band: '1900_plus' });
    const popup = addCounts(page, '2027-02-03', { 'settings.open': 2 }, {});
    expect(buildPing(popup, '2027-02-04', facts())).toEqual(buildPing(page, '2027-02-04', facts()));
    expect(named(popup)).toBe('alice');
    // Nobody shares: there is one report, without a number, and it holds everything.
    const nobody = addCounts(stateWith(), '2027-02-03', { 'settings.open': 2 }, {});
    expect(nobody.popupDays).toEqual([]);
    expect(buildPing(nobody, '2027-02-04', facts()).c).toEqual({ 'settings.open': 2 });
  });

  it('holds use of the popup until two days later, and adds up the days that wait', () => {
    let state = stateWith({ overTime: alice });
    for (const day of ['2027-02-01', '2027-02-02', '2027-02-03', '2027-02-03']) state = addCounts(state, day, use, {});
    expect(popupCountsFor(state, '2027-02-02')).toBeUndefined();
    expect(popupCountsFor(state, '2027-02-04')).toEqual({ 'peek.open': 2 });
    expect(popupCountsFor(state, '2027-02-05')).toEqual({ 'peek.open': 4 });
    expect(popupCountsFor(afterPopupSent(state, '2027-02-04'), '2027-02-05')).toEqual({ 'peek.open': 2 });
  });

  it('gives the popup report no field that matches it to a browser', () => {
    expect(buildPopupReport(use, '0.1.0')).toEqual({ v: 1, kind: 'popup', ext: '0.1.0', c: use });
  });

  it('drops the rating band of another person', () => {
    let state = addCounts(stateWith({ overTime: alice }), '2027-02-03', {}, { handle: 'bob', band: '1900_plus' });
    expect(buildPing(state, '2027-02-04', facts()).band).toBe('1900_plus');
    state = addCounts(state, '2027-02-03', {}, { handle: 'alice' });
    expect(buildPing(state, '2027-02-04', facts()).band).toBe('none');
  });
});

describe('errors in a ping', () => {
  it('keeps the largest body within the 4096 bytes the server accepts', () => {
    const errors = Array.from({ length: 10 }, (_, i) => ({
      f: 'a'.repeat(40),
      n: 'E'.repeat(40),
      m: `${String(i)}${'m'.repeat(79)}`,
      at: Array.from({ length: 3 }, () => `${'x'.repeat(80)}:1234567:1234567`),
      k: 20,
    }));
    const counts = Object.fromEntries(COUNTERS.map((name) => [name, 99]));
    const state = addCounts(stateWith({ errors }), '2027-02-02', counts, {});
    const ping = buildPing(state, '2027-02-03', facts());
    expect(new TextEncoder().encode(JSON.stringify(ping)).length).toBeLessThanOrEqual(4096);
    expect(ping.e.length).toBeGreaterThan(0);
    expect(ping.e.length).toBeLessThan(10);
    expect(afterSent(state, '2027-02-03', ping.e).errors).toEqual(errors.slice(ping.e.length));
  });
});

describe('ping days', () => {
  it('marks the first ping ever, of a week and of a month', () => {
    const flags = (last: string, day: string): number[] => {
      const ping = buildPing(stateWith({ everSent: true, lastSentDay: last }), day, facts());
      return [ping.new, ping.fw, ping.fm];
    };
    expect(flags('2027-02-09', '2027-02-10')).toEqual([0, 0, 0]);
    expect(flags('2027-02-14', '2027-02-15')).toEqual([0, 1, 0]);
    expect(flags('2027-03-31', '2027-04-01')).toEqual([0, 0, 1]);
    expect(flags('2026-02-10', '2027-02-10')).toEqual([0, 1, 1]);
  });

  it('is due once a day, only after activity, at most three tries', () => {
    const idle = stateWith();
    expect(isPingDue(idle, '2027-02-03')).toBe(false);
    const active = addCounts(idle, '2027-02-03', { 'peek.open': 1 }, {});
    expect(isPingDue(active, '2027-02-03')).toBe(true);
    expect(isPingDue({ ...active, tries: { day: '2027-02-03', count: 3 } }, '2027-02-03')).toBe(false);
    expect(isPingDue({ ...active, tries: { day: '2027-02-02', count: 3 } }, '2027-02-03')).toBe(true);
    const sent = afterSent(active, '2027-02-03', []);
    expect(isPingDue(sent, '2027-02-03')).toBe(false);
    expect(nextPingAt(sent, Date.parse('2027-02-03T10:00:00Z'))).toBe(Date.parse('2027-02-04'));
  });

  it('goes out 24 hours after the notice at the earliest, and as late as the server asked', () => {
    const now = Date.parse('2027-02-03T10:00:00Z');
    const day = 86_400_000;
    expect(nextPingAt(stateWith({ noticeAt: now - 1000 }), now)).toBe(now - 1000 + day);
    expect(nextPingAt(stateWith({ noticeAt: now - day }), now)).toBe(now);
    expect(nextPingAt(stateWith({ noticeAt: now - day, retryAt: now + 5 }), now)).toBe(now + 5);
  });

  it('drops the counts it sent and keeps the counts of today', () => {
    let state = addCounts(stateWith(), '2027-02-02', { 'peek.open': 1 }, {});
    state = addCounts(state, '2027-02-03', { 'card.open': 2 }, {});
    expect(afterSent(state, '2027-02-03', []).days).toEqual([{ day: '2027-02-03', counts: { 'card.open': 2 } }]);
  });

  it('caps a counter at 99 and counts active days', () => {
    let state = addCounts(stateWith(), '2027-02-02', { 'peek.open': 90 }, {});
    state = addCounts(state, '2027-02-02', { 'peek.open': 90 }, {});
    expect(state.days).toEqual([{ day: '2027-02-02', counts: { 'peek.open': 99 } }]);
    expect(state.activeDays).toBe(1);
    expect(addCounts(state, '2027-02-04', {}, {}).activeDays).toBe(2);
  });
});
