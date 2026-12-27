import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';

import {
  describeFilter,
  expandContestAbbreviations,
  filterProblems,
  looksLikeHandle,
  parseFilters,
  parsePageContext,
  searchProblemNames,
} from './palette-query';

function problem(key: string, name: string, rating: number, tags: string[], solvedCount = 100): ProblemsetProblem {
  const [, contestId = '0', index = ''] = /^(\d+)(\w+)$/.exec(key) ?? [];
  return { key, contestId: Number(contestId), index, name, rating, tags, solvedCount };
}

describe('parseFilters', () => {
  it('reads tags, a single rating and a solved state', () => {
    expect(parseFilters('dp 1600 unsolved')).toEqual({
      tags: ['dp'],
      lo: 1600,
      hi: 1600,
      solved: false,
      any: true,
      rest: '',
    });
  });

  it('maps aliases to Codeforces tags and prefers the longest alias', () => {
    expect(parseFilters('bs').tags).toEqual(['binary search']);
    expect(parseFilters('binary search').tags).toEqual(['binary search']);
    expect(parseFilters('graph matchings').tags).toEqual(['graph matchings']);
    expect(parseFilters('nt crt').tags).toEqual(['chinese remainder theorem', 'number theory']);
    expect(parseFilters('mitm').tags).toEqual(['meet-in-the-middle']);
    expect(parseFilters('dijkstra bfs').tags).toEqual(['shortest paths', 'dfs and similar']);
  });

  it('matches whole words only', () => {
    expect(parseFilters('dpx').any).toBe(false);
    expect(parseFilters('greedyness').rest).toBe('greedyness');
  });

  it('reads rating ranges with a hyphen, an en dash or a plus', () => {
    expect(parseFilters('1200-1500')).toMatchObject({ lo: 1200, hi: 1500 });
    expect(parseFilters('1200 \u2013 1500')).toMatchObject({ lo: 1200, hi: 1500 });
    expect(parseFilters('2000+')).toMatchObject({ lo: 2000, hi: 3500 });
  });

  it('takes a single number as a rating only when it is a Codeforces rating', () => {
    expect(parseFilters('800')).toMatchObject({ lo: 800, any: true });
    expect(parseFilters('1650')).toMatchObject({ lo: 0, any: false, rest: '1650' });
  });

  it('reads solved and the unsolved synonyms', () => {
    expect(parseFilters('greedy solved').solved).toBe(true);
    expect(parseFilters('greedy new').solved).toBe(false);
    expect(parseFilters('greedy todo').solved).toBe(false);
  });

  it('keeps the words that are not filters', () => {
    expect(parseFilters('Dp Watermelon')).toMatchObject({ tags: ['dp'], rest: 'watermelon' });
  });
});

describe('filterProblems', () => {
  const problems = [
    problem('1A', 'Theatre Square', 1000, ['math']),
    problem('2B', 'The least round way', 2000, ['dp', 'math']),
    problem('3C', 'Tic-tac-toe', 1800, ['dp', '*special']),
    problem('4A', 'Watermelon', 800, ['brute force', 'math']),
  ];

  it('needs every tag, the rating range and the solved state', () => {
    const solved = new Set(['4A']);
    expect(filterProblems(problems, parseFilters('math'), solved).map((p) => p.key)).toEqual(['1A', '2B', '4A']);
    expect(filterProblems(problems, parseFilters('math 800-1000'), solved).map((p) => p.key)).toEqual(['1A', '4A']);
    expect(filterProblems(problems, parseFilters('math unsolved'), solved).map((p) => p.key)).toEqual(['1A', '2B']);
    expect(filterProblems(problems, parseFilters('dp math'), solved).map((p) => p.key)).toEqual(['2B']);
  });

  it('leaves out special problems', () => {
    expect(filterProblems(problems, parseFilters('dp'), new Set()).map((p) => p.key)).toEqual(['2B']);
  });
});

describe('describeFilter', () => {
  it('joins tags, rating and status', () => {
    expect(describeFilter(parseFilters('dp greedy 1200-1400 unsolved'))).toBe(
      'greedy + dp · 1200\u20131400 · unsolved',
    );
    expect(describeFilter(parseFilters('1600 solved'))).toBe('1600 · solved');
  });
});

describe('expandContestAbbreviations', () => {
  it('expands edu and normalizes divisions', () => {
    expect(expandContestAbbreviations('edu 171')).toBe('educational 171');
    expect(expandContestAbbreviations('div2')).toBe('div. 2');
    expect(expandContestAbbreviations('div . 1 and div 3')).toBe('div. 1 and div. 3');
  });
});

describe('searchProblemNames', () => {
  const problems = [
    problem('1A', 'Two Arrays and Swaps', 800, []),
    problem('2A', 'Arrays', 800, []),
    problem('3A', 'Sorting Arrays', 800, []),
    problem('4A', 'Array Sum', 800, []),
  ];

  it('ranks the name itself, then names that start with the text, then names with a word that does', () => {
    expect(searchProblemNames(problems, 'arrays').map((p) => p.value.key)).toEqual(['2A', '3A', '1A']);
    expect(searchProblemNames(problems, 'array').map((p) => p.value.key)).toEqual(['2A', '4A', '3A', '1A']);
  });

  it('puts a word that starts with the text above the text inside a word, and leaves emoji out', () => {
    const owls = [problem('1A', 'Bowls', 800, []), problem('2A', 'Seraphim the Owl', 800, [])];
    expect(searchProblemNames(owls, 'owl').map((p) => p.value.key)).toEqual(['2A', '1A']);
    expect(searchProblemNames(owls, '\u{1F989} owl')).toHaveLength(2);
    expect(searchProblemNames(owls, '1a bowls').map((p) => p.value.key)).toEqual(['1A']);
  });

  it('needs every word and respects the limit', () => {
    expect(searchProblemNames(problems, 'two swaps').map((p) => p.value.key)).toEqual(['1A']);
  });
});

describe('parsePageContext', () => {
  it('reads problemset, contest and gym problem pages', () => {
    expect(parsePageContext('/problemset/problem/1932/c')).toEqual({
      kind: 'problem',
      cid: 1932,
      idx: 'C',
      base: '/contest/1932',
      inProblemset: true,
    });
    expect(parsePageContext('/gym/104000/problem/B')).toEqual({
      kind: 'problem',
      cid: 104000,
      idx: 'B',
      base: '/gym/104000',
      inProblemset: false,
    });
  });

  it('keeps the group in the address of a contest of a group', () => {
    const base = '/group/MWSDmqGsZm/contest/219158';
    expect(parsePageContext(`${base}/problem/b1`)).toEqual({
      kind: 'problem',
      cid: 219158,
      idx: 'B1',
      base,
      inProblemset: false,
    });
    for (const rest of ['', '/', '/submit', '/my', '/standings'])
      expect(parsePageContext(base + rest)).toEqual({ kind: 'contest', cid: 219158, base });
    expect(parsePageContext('/group/MWSDmqGsZm/contests')).toEqual({ kind: 'other' });
  });

  it('reads contest pages and everything else', () => {
    expect(parsePageContext('/contest/1932/standings')).toEqual({ kind: 'contest', cid: 1932, base: '/contest/1932' });
    expect(parsePageContext('/profile/tourist')).toEqual({ kind: 'other' });
  });
});

describe('looksLikeHandle', () => {
  it('accepts handles with a digit, an underscore, a dot, a hyphen or a capital letter', () => {
    expect(['Petr', 'tourist_', 'jiangly2', 'A.G', 'some-one'].every(looksLikeHandle)).toBe(true);
  });

  it('rejects plain lowercase words, problem codes and contest ids', () => {
    expect(['zzqqxxnotathing', 'dijkstra', '1932A', '1932', 'ab', '@x y'].some(looksLikeHandle)).toBe(false);
  });
});
