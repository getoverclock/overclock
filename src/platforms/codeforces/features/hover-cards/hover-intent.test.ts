import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CLOSE_DELAY_MS, HoverIntent, OPEN_DELAY_MS } from './hover-intent';

describe('HoverIntent', () => {
  let log: string[];
  let intent: HoverIntent<string>;

  beforeEach(() => {
    vi.useFakeTimers();
    log = [];
    intent = new HoverIntent<string>({
      open: (target) => log.push(`open ${target}`),
      close: () => log.push('close'),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens only after the pointer rests for the open delay', () => {
    intent.enterTarget('a');
    vi.advanceTimersByTime(OPEN_DELAY_MS - 1);
    expect(log).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(log).toEqual(['open a']);
  });

  it('reads the open delay each time the pointer enters a link', () => {
    let delay = 200;
    const tokenTimed = new HoverIntent<string>({
      open: (target) => log.push(`open ${target}`),
      close: () => log.push('close'),
      openDelayMs: () => delay,
    });
    tokenTimed.enterTarget('a');
    vi.advanceTimersByTime(200);
    expect(log).toEqual(['open a']);
    delay = 500;
    tokenTimed.enterTarget('b');
    vi.advanceTimersByTime(499);
    expect(log).toEqual(['open a']);
    vi.advanceTimersByTime(1);
    expect(log).toEqual(['open a', 'close', 'open b']);
  });

  it('opens at once on keyboard focus and drops a pending pointer open', () => {
    intent.enterTarget('a');
    intent.openNow('b');
    expect(log).toEqual(['open b']);
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    expect(log).toEqual(['open b']);
    intent.openNow('b');
    intent.openNow('c');
    expect(log).toEqual(['open b', 'close', 'open c']);
  });

  it('never opens when the pointer passes over quickly', () => {
    intent.enterTarget('a');
    vi.advanceTimersByTime(100);
    intent.leaveTarget();
    vi.advanceTimersByTime(1000);
    expect(log).toEqual([]);
  });

  it('closes after the close delay once the pointer leaves', () => {
    intent.enterTarget('a');
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    intent.leaveTarget();
    vi.advanceTimersByTime(CLOSE_DELAY_MS - 1);
    expect(log).toEqual(['open a']);
    vi.advanceTimersByTime(1);
    expect(log).toEqual(['open a', 'close']);
    expect(intent.openTarget).toBeNull();
  });

  it('stays open while the pointer is in the card', () => {
    intent.enterTarget('a');
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    intent.leaveTarget();
    vi.advanceTimersByTime(100);
    intent.enterCard();
    vi.advanceTimersByTime(5000);
    expect(log).toEqual(['open a']);
    intent.leaveCard();
    vi.advanceTimersByTime(CLOSE_DELAY_MS);
    expect(log).toEqual(['open a', 'close']);
  });

  it('shows one card at a time when moving to another link', () => {
    intent.enterTarget('a');
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    intent.leaveTarget();
    intent.enterTarget('b');
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    expect(log).toEqual(['open a', 'close', 'open b']);
    expect(intent.openTarget).toBe('b');
  });

  it('closes at once and drops a pending open', () => {
    intent.enterTarget('a');
    vi.advanceTimersByTime(OPEN_DELAY_MS);
    intent.enterTarget('b');
    intent.closeNow();
    vi.advanceTimersByTime(1000);
    expect(log).toEqual(['open a', 'close']);
  });
});
