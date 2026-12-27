import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PREVIEW_GAP_MS, PreviewPacer } from './preview-pacer';

describe('PreviewPacer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('presses at once, then at most once in three seconds however often it is asked', () => {
    const press = vi.fn();
    const pacer = new PreviewPacer(press);
    for (let ask = 0; ask < 5; ask += 1) pacer.refreshNow();
    pacer.settled();
    expect(press).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PREVIEW_GAP_MS - 1);
    expect(press).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(press).toHaveBeenCalledTimes(2);
  });

  it('never has two requests on their way', () => {
    const press = vi.fn();
    const pacer = new PreviewPacer(press);
    pacer.refreshNow();
    pacer.refreshNow();
    vi.advanceTimersByTime(60_000);
    expect(press).toHaveBeenCalledTimes(1);
    pacer.settled();
    expect(press).toHaveBeenCalledTimes(2);
  });

  it('waits for the pause of the writer, and stops', () => {
    const press = vi.fn();
    const pacer = new PreviewPacer(press);
    pacer.refreshAfterPause(800);
    vi.advanceTimersByTime(700);
    pacer.refreshAfterPause(800);
    vi.advanceTimersByTime(700);
    expect(press).not.toHaveBeenCalled();
    pacer.stop();
    vi.advanceTimersByTime(5000);
    expect(press).not.toHaveBeenCalled();
  });
});
