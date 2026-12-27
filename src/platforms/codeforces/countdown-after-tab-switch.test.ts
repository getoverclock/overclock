import { fakeBrowser } from 'wxt/testing/fake-browser';

import { playSound } from '@/core/sound/sound-player';
import { saveSettings } from '@/settings/settings';

import { contestSounds } from './features/contest-sounds';
import { contestTimeLine } from './features/contest-time-line';
import { parseProblemRoute } from './page-routes';
import { contestTimeLeftLabel } from './ui/contest-time-left';

vi.mock('@/core/sound/sound-player', () => ({ playSound: vi.fn() }));

const LOADED_AT = Date.UTC(2026, 11, 25, 12);
const HOUR = 3_600_000;
const URL_OF_PAGE = new URL('https://codeforces.com/contest/2291/problem/A');
/** The countdown of a long contest. The script of Codeforces leaves such a text alone. */
const STANDS_STILL = '<span class="countdown before-contest-2291-finish"><span title="66:34:00">3 days</span></span>';

const startPage = async (countdown: string): Promise<void> => {
  document.body.innerHTML = countdown;
  void contestTimeLine.start(URL_OF_PAGE);
  void contestSounds.start(URL_OF_PAGE);
  await vi.advanceTimersByTimeAsync(300);
};
/** The computer slept or the tab was hidden: the clock went on, no timer ran. Then the person looks at the tab. */
const comeBackAfter = async (ms: number): Promise<void> => {
  vi.setSystemTime(Date.now() + ms);
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(2000);
};
const lineSays = (): string | null | undefined =>
  document.querySelector('.oc-contest-line')?.getAttribute('aria-valuetext');

describe('the time left after the tab comes back', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ now: LOADED_AT });
    vi.spyOn(performance, 'timeOrigin', 'get').mockReturnValue(LOADED_AT);
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    vi.mocked(playSound).mockClear();
    fakeBrowser.reset();
    sessionStorage.clear();
    await saveSettings({ contestTimeLine: true, soundEnabled: true });
  });
  afterEach(() => {
    document.body.replaceChildren();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('is not the one of the page load in the time line', async () => {
    await startPage(STANDS_STILL);
    expect(lineSays()).toMatch(/^2d 18h left/);
    await comeBackAfter(20 * HOUR);
    expect(lineSays()).toMatch(/^1d 22h left/);
  });

  it('is not the one of the page load in the Zen bar, also when Zen starts hours later', async () => {
    document.body.innerHTML = STANDS_STILL;
    vi.setSystemTime(LOADED_AT + 20 * HOUR);
    const clock = contestTimeLeftLabel(parseProblemRoute(URL_OF_PAGE.pathname)!);
    clock.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(clock.element.textContent).toBe('1d 22h left');
    await comeBackAfter(20 * HOUR);
    expect(clock.element.textContent).toBe('1d 2h left');
    clock.stop();
  });

  it('plays the sounds of the last minutes in time', async () => {
    await startPage(STANDS_STILL);
    await comeBackAfter(66 * HOUR + 28 * 60_000);
    expect(playSound).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(playSound).toHaveBeenCalledExactlyOnceWith('contest-ending-soon');
  });

  it('is what a countdown that ticks says, after the computer slept', async () => {
    await startPage('<span class="countdown before-contest-2291-finish">05:00:00</span>');
    // Codeforces' own countdown, which its script brings up to date in the second after the tab comes back.
    document.querySelector('.countdown')!.textContent = '03:20:00';
    await comeBackAfter(HOUR);
    expect(lineSays()).toMatch(/^3:(?:20:00|19:5\d) left/);
  });
});
