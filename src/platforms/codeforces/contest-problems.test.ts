import { fakeBrowser } from 'wxt/testing/fake-browser';

import { cacheStorageKey } from '@/core/storage/cache';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';

import { contestProblems, orderContestProblems } from './contest-problems';

const CONTEST_PAGE = `<table class="problems">
  <tr><th>#</th><th>Name</th></tr>
  <tr><td class="id"><a href="/contest/2294/problem/A"> A </a></td><td><a href="/contest/2294/problem/A">First</a></td></tr>
  <tr><td class="id"><a href="/contest/2294/problem/B">B</a></td><td><a href="/contest/2294/problem/B">Second</a></td></tr>
</table>`;

function problem(contestId: number, index: string): ProblemsetProblem {
  return { contestId, index, name: `Problem ${index}`, tags: [] } as unknown as ProblemsetProblem;
}

/** Each test reads another contest page, because one page view keeps its list. */
function sidebarOf(contestId: number): void {
  document.body.innerHTML = `<div id="sidebar"><table class="rtable"><tr><th><a href="https://codeforces.com/contest/${String(contestId)}">Round</a></th></tr></table></div>`;
}

describe('orderContestProblems', () => {
  it('keeps one contest and sorts B1 before B2 and both before C', () => {
    const ordered = orderContestProblems(
      [problem(7, 'C'), problem(8, 'A'), problem(7, 'B2'), problem(7, 'A'), problem(7, 'B1')],
      7,
    );
    expect(ordered.map((entry) => entry.index)).toEqual(['A', 'B1', 'B2', 'C']);
  });
});

describe('contestProblems', () => {
  const answer = vi.fn<() => Promise<Response>>();

  beforeEach(() => {
    fakeBrowser.reset();
    answer.mockReset();
    answer.mockImplementation(() => Promise.resolve(new Response(CONTEST_PAGE)));
    vi.stubGlobal('fetch', answer);
  });

  it('takes the cached problemset and asks Codeforces nothing', async () => {
    sidebarOf(1);
    await fakeBrowser.storage.local.set({
      [cacheStorageKey('problemset')]: { t: Date.now(), v: [problem(1, 'B'), problem(1, 'A')] },
    });
    const listed = await contestProblems({ contestId: 1, index: 'A' });
    expect(listed.map((entry) => entry.index)).toEqual(['A', 'B']);
    expect(answer).not.toHaveBeenCalled();
  });

  it('reads the contest page once for every caller when the problemset does not know the contest', async () => {
    sidebarOf(2);
    const [first, second] = await Promise.all([
      contestProblems({ contestId: 2, index: 'A' }),
      contestProblems({ contestId: 2, index: 'A' }),
    ]);
    expect(first).toEqual([
      { index: 'A', name: 'First' },
      { index: 'B', name: 'Second' },
    ]);
    expect(second).toEqual(first);
    await contestProblems({ contestId: 2, index: 'A' });
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it('asks nothing when the caller may not read the page, or the page links to no contest', async () => {
    sidebarOf(3);
    expect(await contestProblems({ contestId: 3, index: 'A' }, false)).toEqual([]);
    document.body.innerHTML = '';
    expect(await contestProblems({ contestId: 3, index: 'A' })).toEqual([]);
    expect(answer).not.toHaveBeenCalled();
  });

  it('is empty when the contest page does not list the problem', async () => {
    sidebarOf(4);
    expect(await contestProblems({ contestId: 4, index: 'Z' })).toEqual([]);
  });

  it('tries again after a read that failed', async () => {
    sidebarOf(5);
    answer.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    expect(await contestProblems({ contestId: 5, index: 'A' })).toEqual([]);
    expect(await contestProblems({ contestId: 5, index: 'A' })).toHaveLength(2);
  });

  it.each([
    ['a check page sent with 200', 6, '<title>Just a moment...</title>'],
    ['a contest page without problems', 7, '<table class="problems"><tr><th>#</th></tr></table>'],
  ])('tries again after %s', async (_, contestId, html) => {
    sidebarOf(contestId);
    answer.mockImplementationOnce(() => Promise.resolve(new Response(html)));
    expect(await contestProblems({ contestId, index: 'A' })).toEqual([]);
    expect(await contestProblems({ contestId, index: 'A' })).toHaveLength(2);
    expect(answer).toHaveBeenCalledTimes(2);
  });
});
