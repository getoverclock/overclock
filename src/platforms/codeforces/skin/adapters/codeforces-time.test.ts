import { formatExactTime, formatPostDate, readCodeforcesTime } from './codeforces-time';
import { communityShortDates } from './short-dates';

const NOW = new Date('2026-12-22T00:00:00Z');

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Kolkata');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  document.head.innerHTML = '<meta name="utc_offset" content="+03:00">';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  document.head.replaceChildren();
});

describe('readCodeforcesTime', () => {
  it('reads a server time as the instant it names, across midnight', () => {
    const date = readCodeforcesTime('Dec/12/2026 23:32', document);
    expect(date?.toISOString()).toBe('2026-12-12T20:32:00.000Z');
    expect(date && formatExactTime(date)).toBe('Sun, Dec 13, 2026, 02:02 UTC+5:30');
  });

  it("reads a title that Codeforces' script already moved to the user's zone in that zone", () => {
    expect(readCodeforcesTime('13.12.2026 02:02 UTC+5.5', document)?.toISOString()).toBe('2026-12-12T20:32:00.000Z');
  });
});

describe('formatPostDate', () => {
  it.each([
    ['2026-12-21T20:00:00Z', '01:30'],
    ['2026-12-18T20:00:00Z', 'Dec 19, 01:30'],
    ['2026-12-12T20:32:00Z', 'Dec 13'],
    ['2025-12-12T20:32:00Z', 'Dec 13, 2025'],
  ])('writes %s as %s', (instant, words) => {
    expect(formatPostDate(new Date(instant), NOW)).toBe(words);
  });
});

describe('communityShortDates', () => {
  const time = (holder: string): HTMLElement => {
    document.body.innerHTML = `<div class="${holder}"><span class="format-humantime" title="Dec/12/2026 23:32">9 days ago</span></div>`;
    return document.querySelector<HTMLElement>('.format-humantime') ?? document.body;
  };

  it("shows a comment's day in the user's zone, as its own hover text says it, and puts the words back", () => {
    const comment = time('comment-table');
    communityShortDates.adapt(comment);
    expect(comment.textContent).toBe('Dec 13');
    expect(comment.querySelector('span')?.title).toBe('Sun, Dec 13, 2026, 02:02 UTC+5:30');
    expect(comment.title).toBe('Dec/12/2026 23:32');
    communityShortDates.revert?.(comment);
    expect(comment.innerHTML).toBe('9 days ago');
  });

  it('keeps the clock of an old message in a talk', () => {
    const message = time('talks-list');
    communityShortDates.adapt(message);
    expect(message.textContent).toBe('Dec 13, 02:02');
  });
});
