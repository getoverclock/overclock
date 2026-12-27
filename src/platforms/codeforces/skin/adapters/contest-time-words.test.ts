import { beforeEach, describe, expect, it } from 'vitest';

import { contestTimeWords } from './contest-time-words';

const LINK = 'https://www.timeanddate.com/worldclock/fixedtime.html?day=20&month=12&year=2026&hour=12&min=5&sec=0';

function draw(words: string, place = '166'): HTMLAnchorElement {
  document.body.innerHTML = `<div class="ttypography"><p>on <a class="contest-time" contestid="2299" href="${LINK}&p1=${place}"><span class="format-time-with-dow">${words}</span></a>, then</p></div>`;
  const span = document.querySelector<HTMLElement>(contestTimeWords.selector);
  if (!span) throw new Error('no time');
  contestTimeWords.adapt(span);
  return document.querySelector('a')!;
}

describe('contestTimeWords', () => {
  beforeEach(() => {
    document.documentElement.lang = 'en';
  });

  it("writes the user's time in the markup of Codeforces' script", () => {
    const start = new Date(Date.UTC(2026, 11, 20, 9, 5));
    const minutesEast = -start.getTimezoneOffset();
    const link = draw('Dec/20/2026 12:05 (Moscow time)');
    if (minutesEast === 0) {
      expect(link.textContent).toBe('Dec/20/2026 12:05 (Moscow time)');
      return;
    }
    const clock = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
    expect(link.firstChild?.textContent).toMatch(new RegExp(`^[A-Z][a-z]+day, December \\d+, 2026 at ${clock}$`));
    expect(link.querySelector('sup.tz-superscript')?.textContent).toBe(
      `UTC${minutesEast < 0 ? '-' : '+'}${String(Math.abs(minutesEast) / 60)}`,
    );
    expect(link.querySelector('.format-time-with-dow')).toBeNull();
  });

  it.each([
    ['a text in another form', '20.12.2026 12:05', '166'],
    ['a link in another zone', 'Dec/20/2026 12:05 (Moscow time)', '248'],
  ])('leaves %s to Codeforces', (_, words, place) => {
    expect(draw(words, place).textContent).toBe(words);
  });

  it('leaves a Russian page to Codeforces', () => {
    document.documentElement.lang = 'ru';
    expect(draw('Dec/20/2026 12:05 (Moscow time)').querySelector('.format-time-with-dow')).not.toBeNull();
  });
});
