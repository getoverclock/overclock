import {
  isEduCoursePath,
  isProblemsetListPath,
  parseContestAddress,
  parseContestListRoute,
  parseProblemRoute,
} from './page-routes';

describe('parseProblemRoute', () => {
  it('links problemset problems to their contest', () => {
    expect(parseProblemRoute('/problemset/problem/1932/c')).toEqual({
      contestId: 1932,
      index: 'C',
      basePath: '/contest/1932',
      kind: 'problemset',
      key: '1932C',
    });
  });

  it.each([
    ['/contest/1932/problem/B1', 'contest', '/contest/1932', '1932B1'],
    ['/gym/102001/problem/A', 'gym', '/gym/102001', '102001A'],
    ['/group/abc123/contest/45/problem/d', 'group', '/group/abc123/contest/45', '45D'],
  ])('parses %s as a %s problem', (path, kind, basePath, key) => {
    expect(parseProblemRoute(path)).toMatchObject({ kind, basePath, key });
  });

  it('returns null for other pages', () => {
    expect(parseProblemRoute('/contest/1932')).toBeNull();
    expect(parseProblemRoute('/profile/tourist')).toBeNull();
  });
});

describe('isProblemsetListPath', () => {
  it.each(['/problemset', '/problemset/', '/problemset/page/3', '/problemset/page/3/'])('accepts %s', (path) => {
    expect(isProblemsetListPath(path)).toBe(true);
  });

  it('rejects problem pages and other lists', () => {
    expect(isProblemsetListPath('/problemset/problem/1/A')).toBe(false);
    expect(isProblemsetListPath('/problemset/status')).toBe(false);
  });
});

describe('isEduCoursePath', () => {
  it.each([
    ['/edu/course/2', true],
    ['/edu/course/2/', true],
    ['/edu/courses', false],
    ['/edu/course/2/lesson/4', false],
    ['/edu/course/2/students', false],
  ])('%s: %s', (path, isCourse) => {
    expect(isEduCoursePath(path)).toBe(isCourse);
  });
});

describe('parseContestListRoute', () => {
  it('parses contest and gym problem lists', () => {
    expect(parseContestListRoute('/contest/1932')).toEqual({ kind: 'contest', contestId: 1932 });
    expect(parseContestListRoute('/gym/102001/')).toEqual({ kind: 'gym', contestId: 102001 });
  });

  it('reads a contest of a group as a gym', () => {
    expect(parseContestListRoute('/group/MWSDmqGsZm/contest/219158')).toEqual({ kind: 'gym', contestId: 219158 });
    expect(parseContestAddress('/group/MWSDmqGsZm/contest/219158/standings/friends/true')).toEqual({
      basePath: '/group/MWSDmqGsZm/contest/219158',
      contestId: 219158,
      gym: true,
      page: '/standings/friends/true',
    });
    expect(parseContestAddress('/group/MWSDmqGsZm/contests')).toBeNull();
  });

  it('returns null for contest subpages', () => {
    expect(parseContestListRoute('/contest/1932/standings')).toBeNull();
    expect(parseContestListRoute('/contest/1932/problem/A')).toBeNull();
  });
});
