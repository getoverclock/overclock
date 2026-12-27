import type { RecentAction } from './api/types';
import { activityOf, recentPostsOf, withHomeVisit } from './recent-activity';
import { VISIT_GAP_MS } from './seen-posts';

const comment = (post: number, id: number, time: number, by = 'paper_comet_x'): RecentAction => ({
  timeSeconds: time,
  blogEntry: { id: post },
  comment: { id, creationTimeSeconds: time, commentatorHandle: by },
});

describe('recentPostsOf', () => {
  it('gives each post its newest action and the times of its comments', () => {
    const posts = recentPostsOf(
      [comment(7, 1, 500), { timeSeconds: 450, blogEntry: { id: 8 } }, comment(7, 2, 400), comment(7, 3, 300)],
      'ada',
    );
    expect(posts).toEqual([
      [7, 500, [500, 400, 300]],
      [8, 450, []],
    ]);
  });

  it('counts a comment once, and leaves out the own comments and the actions without a post', () => {
    const posts = recentPostsOf(
      [comment(7, 1, 500, 'Ada'), comment(7, 2, 400), comment(7, 2, 400), { timeSeconds: 9 }],
      'ada',
    );
    expect(posts).toEqual([[7, 500, [400]]]);
  });
});

describe('activityOf', () => {
  const posts = [[7, 500, [500, 400, 300]]] as const;

  it('counts the comments after the last visit', () => {
    expect(activityOf(posts, 350_000).get(7)).toEqual({ newestAt: 500, newComments: 2 });
    expect(activityOf(posts, 500_000).get(7)?.newComments).toBe(0);
  });

  it('counts nothing on the first visit', () => {
    expect(activityOf(posts, 0).get(7)).toEqual({ newestAt: 500, newComments: 0 });
  });
});

describe('withHomeVisit', () => {
  const NOW = 1_900_000_000_000;

  it('has no visit before the first one', () => {
    expect(withHomeVisit(undefined, NOW)).toEqual({ at: NOW, before: 0 });
    expect(withHomeVisit('broken', NOW)).toEqual({ at: NOW, before: 0 });
  });

  it('starts a new visit after the gap and keeps the old count within it', () => {
    const last = NOW - VISIT_GAP_MS;
    expect(withHomeVisit({ at: last, before: 5 }, NOW)).toEqual({ at: NOW, before: last });
    expect(withHomeVisit({ at: last + 1, before: 5 }, NOW)).toEqual({ at: NOW, before: 5 });
  });

  it('survives a clock that was set back', () => {
    expect(withHomeVisit({ at: NOW + 9e6, before: 5 }, NOW)).toEqual({ at: NOW, before: NOW });
  });
});
