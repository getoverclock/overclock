import { describe, expect, it } from 'vitest';

import { withNextContest, withUnlistedAttention } from './derived-next-contest';

const row = (id: number, division: number): string => `<tr
 data-contestId="${String(id)}"
><td>Round 7 (Div. ${String(division)})</td><td class="state">Before start <span class="countdown">70:00:00</span></td><td style="font-size:0.8em;"><a class="red-link" href="/contestRegistration/${String(id)}">Register &raquo;</a></td></tr>`;
const PAGE = `<div id="sidebar"><a href="/contest/2291/standings">ICPC 2026 Challenge</a><a href="/contestRegistration/2291">Register now</a></div>
<table>${row(2302, 1)}${row(2303, 2)}${row(2304, 3)}</table>`;

describe('the contest list at another moment', () => {
  it('changes only the row of the next contest', () => {
    expect(withNextContest(PAGE, 'register')).toBe(PAGE);
    for (const state of ['registered', 'running', 'closed'] as const) {
      const html = withNextContest(PAGE, state);
      expect(html).toContain(row(2302, 1));
      expect(html).toContain(row(2304, 3));
      expect(html).not.toContain('/contestRegistration/2303');
    }
  });

  it('writes the state that it is asked for', () => {
    expect(withNextContest(PAGE, 'registered')).toContain('Registration completed');
    expect(withNextContest(PAGE, 'closed')).toContain('Registration closed');
    const running = withNextContest(PAGE, 'running');
    expect(running).toContain('<a class="red-link" href="/contest/2303">Enter &raquo;</a>');
    expect(running).toContain('<div>Running</div><div><span class="countdown">01:12:33</span></div>');
  });

  it('names a contest beside the list that the list does not have', () => {
    const html = withUnlistedAttention(PAGE);
    expect(html).toContain('/contest/9901/standings');
    expect(html).not.toContain('2291');
  });

  it('refuses a page without the contest', () => {
    expect(() => withNextContest('<table></table>', 'closed')).toThrow('no contest 2303');
    expect(() => withUnlistedAttention('<table></table>')).toThrow('the saved contest list has no');
  });
});
