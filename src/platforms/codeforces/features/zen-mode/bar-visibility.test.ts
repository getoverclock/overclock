import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BAR_HIDE_DELAY_MS,
  BAR_REVEAL_EDGE_PX,
  BAR_SHOWN_AT_START_MS,
  type BarVisibility,
  barVisibility,
} from './bar-visibility';

describe('Zen bar visibility', () => {
  let bar: BarVisibility;
  let changes: boolean[];

  beforeEach(() => {
    vi.useFakeTimers();
    changes = [];
    bar = barVisibility(true, (visible) => changes.push(visible));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays after a page load until the first input, then hides after its normal delay', () => {
    bar.hold('load', true);
    bar.showAtStart();
    vi.advanceTimersByTime(BAR_SHOWN_AT_START_MS * 10);
    expect(bar.visible).toBe(true);
    bar.hold('load', false);
    vi.advanceTimersByTime(BAR_HIDE_DELAY_MS);
    expect(bar.visible).toBe(false);
  });

  it('shows for 2 seconds after a toggle, then hides', () => {
    bar.showAtStart();
    vi.advanceTimersByTime(BAR_SHOWN_AT_START_MS - 1);
    expect(bar.visible).toBe(true);
    vi.advanceTimersByTime(1);
    expect(bar.visible).toBe(false);
    expect(changes).toEqual([false]);
  });

  it('returns when the pointer comes within 56 px of the top and hides 800 ms after it leaves', () => {
    bar.showAtStart();
    vi.advanceTimersByTime(BAR_SHOWN_AT_START_MS);
    bar.pointerAt(BAR_REVEAL_EDGE_PX + 1);
    expect(bar.visible).toBe(false);
    bar.pointerAt(BAR_REVEAL_EDGE_PX);
    expect(bar.visible).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(bar.visible).toBe(true);
    bar.pointerAt(400);
    vi.advanceTimersByTime(BAR_HIDE_DELAY_MS - 1);
    expect(bar.visible).toBe(true);
    vi.advanceTimersByTime(1);
    expect(bar.visible).toBe(false);
  });

  it('stays while the pointer is at the top during the first 2 seconds', () => {
    bar.showAtStart();
    bar.pointerAt(10);
    vi.advanceTimersByTime(BAR_SHOWN_AT_START_MS * 3);
    expect(bar.visible).toBe(true);
  });

  it('stays while focus is in it or its popover is open, whatever the pointer does', () => {
    bar.showAtStart();
    bar.hold('focus', true);
    vi.advanceTimersByTime(10_000);
    expect(bar.visible).toBe(true);
    bar.hold('popover', true);
    bar.hold('focus', false);
    bar.pointerAt(500);
    vi.advanceTimersByTime(10_000);
    expect(bar.visible).toBe(true);
    bar.hold('popover', false);
    vi.advanceTimersByTime(BAR_HIDE_DELAY_MS);
    expect(bar.visible).toBe(false);
  });

  it('shows again when focus enters the hidden bar, so Tab reaches it', () => {
    bar.showAtStart();
    vi.advanceTimersByTime(BAR_SHOWN_AT_START_MS);
    expect(bar.visible).toBe(false);
    bar.hold('focus', true);
    expect(bar.visible).toBe(true);
  });

  it('never hides when the user turns off "Hide the bar while I read"', () => {
    bar.setHidesWhileReading(false);
    bar.showAtStart();
    bar.pointerAt(600);
    vi.advanceTimersByTime(60_000);
    expect(bar.visible).toBe(true);
    bar.setHidesWhileReading(true);
    vi.advanceTimersByTime(BAR_HIDE_DELAY_MS);
    expect(bar.visible).toBe(false);
  });
});
