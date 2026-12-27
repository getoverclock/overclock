import { describe, expect, it } from 'vitest';

import { chosenContestsPath, ROUND_PAGES, roundPath, withChosenContests, withRunningRound } from './derived-contests';

const row = (id: number): string => `<tr\n data-contestId="${String(id)}"\n><td>Round ${String(id)}</td></tr>`;
const list = (caption: string, rows: string): string =>
  `<div class="datatable"><div>${caption}</div><div><table><tr><th>Name</th></tr>${rows}</table></div></div>`;
const box = (title: string): string => `<div class="roundbox sidebox"><div>${title}</div></div>`;
const PAGE = `<div id="sidebar">${box('Pay attention')}${box('Past contests filter')}${box('Recent')}</div>
<div id="pageContent"><div class="contestList">${list('Current or upcoming contests', row(3) + row(2))}
<div class="contests-table">${list('Past contests', row(1))}<div class="pagination"><ul><li>1</li></ul></div></div></div></div>`;

describe('the page of chosen contests', () => {
  it('holds the chosen rows in the table of the past contests, with the note and without the filter', () => {
    const html = withChosenContests(PAGE, [3, 1]);
    expect([...html.matchAll(/data-contestId="(\d+)"/g)].map(([, id]) => id)).toEqual(['3', '1']);
    expect(html.match(/class="datatable"/g)).toHaveLength(1);
    expect(html).toContain('<div class="contests-table"><div class="datatable"><div>Contests</div>');
    expect(html).toContain('<a href="/contests">the link</a>');
    expect(html).not.toMatch(/filter|pagination/);
    expect(html).toContain('Recent');
    expect(html.match(/<div/g)?.length).toBe(html.match(/<\/div>/g)?.length);
  });

  it('has the countdown over the table before a round', () => {
    expect(withChosenContests(PAGE, [3], true)).toMatch(
      /class="countdown"[^>]*>[\d:]+<\/div><div class="contests-table"/,
    );
    expect(withChosenContests(PAGE, [3])).not.toContain('countdown');
  });

  it('refuses a contest that the saved list does not have', () => {
    expect(() => withChosenContests(PAGE, [7])).toThrow('no contest 7');
    expect(chosenContestsPath([3, 1])).toBe('/contests/3,1');
  });

  it('has only the running contests under the head of the upcoming list during a round', () => {
    const saved = PAGE.replaceAll(row(3), row(2299) + row(3));
    for (const round of Object.values(ROUND_PAGES)) {
      const html = withRunningRound(saved, round);
      expect(html.match(/data-contestId/g)).toHaveLength(round.contests.length);
      expect(html.match(/class="datatable"/g)).toHaveLength(1);
      expect(html.includes('contests-table')).toBe(round.form === 'past');
      expect(html).toContain('* To view the complete list, click <a href="/contests?complete=true">the link</a>.');
      expect(html).not.toMatch(/Current or upcoming contests|Past contests/);
      expect(html.match(/<div/g)?.length).toBe(html.match(/<\/div>/g)?.length);
    }
    expect(ROUND_PAGES['running-several'] && roundPath(ROUND_PAGES['running-several'])).toBe('/contests/2291,2299');
  });
});
