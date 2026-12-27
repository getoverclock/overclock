import { describe, expect, it } from 'vitest';

import type { RatingDisplay } from '@/settings/settings';

import { describeCodeforcesLink } from './note-links';

const known = (ratingDisplay: RatingDisplay, { solved = false, revealAfterSolve = true } = {}) => ({
  problems: new Map([['1932C', { name: 'LR-remainders', rating: 1400 }]]),
  contests: new Map([[1932, 'Codeforces Round 927 (Div. 3)']]),
  solved: new Set(solved ? ['1932C'] : []),
  settings: { ratingDisplay, revealAfterSolve },
});
const PROBLEM = 'https://codeforces.com/contest/1932/problem/C';

describe('describeCodeforcesLink', () => {
  it('names a problem, and shows its rating only as the settings allow', () => {
    expect(describeCodeforcesLink(PROBLEM, known('shown'))).toMatchObject({
      code: '1932C',
      name: 'LR-remainders',
      after: '1400',
    });
    expect(describeCodeforcesLink(PROBLEM, known('hidden'))).toEqual({
      icon: 'problem',
      code: '1932C',
      name: 'LR-remainders',
    });
    const color = describeCodeforcesLink(PROBLEM, known('color'));
    expect(typeof color?.after).toBe('function');
    expect(JSON.stringify(color)).not.toContain('1400');
  });

  it('reveals the rating after a solve only with that setting on', () => {
    expect(describeCodeforcesLink(PROBLEM, known('hidden', { solved: true }))?.after).toBe('1400');
    expect(
      describeCodeforcesLink(PROBLEM, known('hidden', { solved: true, revealAfterSolve: false }))?.after,
    ).toBeUndefined();
  });

  it('says what the address says while nothing is known', () => {
    const facts = (path: string) => {
      const { code, name, after } = describeCodeforcesLink(`https://codeforces.com${path}`, null) ?? {};
      return [code, name, after].filter(Boolean).join(' ');
    };
    expect(facts('/problemset/problem/4/A')).toBe('4A Problem');
    expect(facts('/contest/1932')).toBe('Contest 1932');
    expect(facts('/contest/1932/standings/friends/true')).toBe('Contest 1932 Standings');
    expect(facts('/gym/102001')).toBe('Gym 102001');
    expect(facts('/contest/1932/submission/246')).toBe('Submission 246 Contest 1932');
    expect(facts('/group/MWSDmqGsZm/contest/219158/standings')).toBe('Contest 219158 Standings');
    expect(facts('/group/MWSDmqGsZm/contest/219158/submission/246')).toBe('Submission 246 Contest 219158');
    expect(facts('/problemset/submission/1932/246')).toBe('Submission 246 Contest 1932');
    expect(facts('/blog/entry/126#comment-9')).toBe('Blog post 126 Comment');
    expect(facts('/profile/some_one')).toBe('some_one Profile');
  });

  it('leaves every other address to the plain card', () => {
    expect(describeCodeforcesLink('https://codeforces.com.evil.example/contest/1', null)).toBeNull();
    expect(describeCodeforcesLink('https://codeforces.com/help', null)).toBeNull();
  });
});
