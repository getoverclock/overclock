import { fakeBrowser } from 'wxt/testing/fake-browser';

import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { saveSettings } from '@/settings/settings';

import { type ContestTimeLeftLabel, contestTimeLeftLabel } from './contest-time-left';

const clockOn = (path: string): ContestTimeLeftLabel => contestTimeLeftLabel(parseProblemRoute(path)!);
const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);

describe('the contest time in the Zen bar', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    sessionStorage.clear();
    vi.useFakeTimers();
    document.body.innerHTML = '<span class="countdown before-contest-2291-finish">01:15:02</span>';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts down from the page's own countdown, once a second, in the tones of the time line", async () => {
    const clock = clockOn('/contest/2291/problem/A');
    clock.start();
    await settle();
    expect(clock.element.hidden).toBe(false);
    expect(clock.element.textContent).toBe('1:15:02 left');
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(clock.element.textContent).toBe('1:14:59 left');
    await vi.advanceTimersByTimeAsync(3600_000);
    expect(clock.element.dataset.ocTone).toBe('warn');
    clock.stop();
  });

  it('goes away at the end of the contest and stops ticking', async () => {
    document.body.innerHTML = '<span class="countdown before-contest-2291-finish">00:00:02</span>';
    const clock = clockOn('/contest/2291/problem/A');
    clock.start();
    await settle();
    expect(clock.element.dataset.ocTone).toBe('bad');
    await vi.advanceTimersByTimeAsync(3000);
    expect(clock.element.hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    clock.stop();
  });

  it('follows the setting of the contest time line', async () => {
    await saveSettings({ contestTimeLine: false });
    const clock = clockOn('/contest/2291/problem/A');
    clock.start();
    await settle();
    expect(clock.element.hidden).toBe(true);
    await saveSettings({ contestTimeLine: true });
    await settle();
    expect(clock.element.hidden).toBe(false);
    await saveSettings({ contestTimeLine: false });
    await settle();
    expect(clock.element.hidden).toBe(true);
    clock.stop();
  });

  it('shows nothing without a running contest, and ticks no more once Zen is off', async () => {
    const other = clockOn('/contest/1/problem/A');
    other.start();
    const archive = clockOn('/problemset/problem/2291/A');
    archive.start();
    await settle();
    expect([other.element.hidden, archive.element.hidden]).toEqual([true, true]);
    const clock = clockOn('/contest/2291/problem/A');
    clock.start();
    await settle();
    clock.stop();
    expect(vi.getTimerCount()).toBe(0);
    other.stop();
  });
});
