import { problemUrl } from './problem-url';

describe('problemUrl', () => {
  it('links problemset, gym and named problemset problems', () => {
    expect(problemUrl({ contestId: 1932, index: 'C' })).toBe('/problemset/problem/1932/C');
    expect(problemUrl({ contestId: 104_000, index: 'B' })).toBe('/gym/104000/problem/B');
    expect(problemUrl({ problemsetName: 'acmsguru', index: '100' })).toBe('/problemsets/acmsguru/problem/99999/100');
  });
});
