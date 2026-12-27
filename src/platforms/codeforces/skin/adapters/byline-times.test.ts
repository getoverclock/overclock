import { bylineTimes } from './byline-times';

const RECENT = 'Dec/19/2026 04:05';
const OLD = 'Dec/12/2026 23:32';

function byline(title: string, words: string): HTMLElement {
  document.body.innerHTML = `<div class="topic"><div class="info">By <a class="rated-user">cry</a>, <span class="format-humantime" title="${title}">${words}</span></div></div>`;
  const time = document.querySelector<HTMLElement>(bylineTimes.selector);
  if (!time) throw new Error('no byline time');
  bylineTimes.adapt(time);
  return time;
}

const shown = (time: HTMLElement): HTMLElement | null => time.querySelector<HTMLElement>('span:not([class])');
const spoken = (time: HTMLElement): string => time.querySelector('.oc-post-time-exact')?.textContent ?? '';

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Kolkata');
  vi.useFakeTimers({ now: new Date('2026-12-22T00:00:00Z'), toFake: ['Date'] });
  document.head.innerHTML = '<meta name="utc_offset" content="+03:00">';
  history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  document.head.replaceChildren();
  history.replaceState(null, '', '/');
});

describe('bylineTimes', () => {
  it("keeps Codeforces' relative words in a feed for a post younger than 7 days", () => {
    expect(shown(byline(RECENT, '3 days ago'))?.textContent).toBe('3 days ago');
  });

  it("shows the day of an older post in the user's zone, the day its hover text says", () => {
    const time = shown(byline(OLD, '9 days ago'));
    expect(time?.textContent).toBe('Dec 13');
    expect(time?.title).toBe('Sun, Dec 13, 2026, 02:02 UTC+5:30');
  });

  it('shows the date and clock on the page of a recent post', () => {
    history.replaceState(null, '', '/blog/entry/159436');
    expect(shown(byline(RECENT, '3 days ago'))?.textContent).toBe('Dec 19, 06:35');
  });

  it('gives the exact time with its zone on hover and to screen readers', () => {
    const time = byline(RECENT, '3 days ago');
    expect(shown(time)?.title).toBe('Sat, Dec 19, 2026, 06:35 UTC+5:30');
    expect(spoken(time)).toBe(', Sat, Dec 19, 2026, 06:35 UTC+5:30');
  });

  it("leaves the outer title alone, because Codeforces' script reads and rewrites it after load", () => {
    expect(byline(RECENT, '3 days ago').title).toBe(RECENT);
  });

  it('changes nothing when the title holds no date', () => {
    expect(byline('soon', '3 days ago').innerHTML).toBe('3 days ago');
  });

  it("puts Codeforces' text back on revert, and can adapt again", () => {
    const time = byline(OLD, '9 days ago');
    bylineTimes.revert?.(time);
    expect(time.innerHTML).toBe('9 days ago');
    bylineTimes.adapt(time);
    expect(shown(time)?.textContent).toBe('Dec 13');
  });
});
