import type { DescribeLink, LinkFacts } from '@/core/markdown-editor/link-cards';
import {
  peekContestInfo,
  peekContestProblems,
  peekGymInfo,
  peekProblemset,
  peekUserSummary,
} from '@/platforms/codeforces/api/queries';
import { parseContestListRoute, parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { currentHandle } from '@/platforms/codeforces/session';
import { ratingDisplayOf, ratingLevelChip, ratingLevelIndex } from '@/platforms/codeforces/ui/rating-level';
import { getSettings, onSettingsChanged, type Settings } from '@/settings/settings';

/** What the browser already holds about problems and contests. Nothing here is ever loaded for a link. */
interface KnownNames {
  readonly problems: ReadonlyMap<string, { readonly name: string; readonly rating: number }>;
  readonly contests: ReadonlyMap<number, string>;
  readonly solved: ReadonlySet<string>;
  readonly settings: Pick<Settings, 'ratingDisplay' | 'revealAfterSolve'>;
}

/** What a Codeforces address says by itself, with the names and the rating that are known; null for other addresses. */
export function describeCodeforcesLink(href: string, known: KnownNames | null): LinkFacts | null {
  const url = new URL(href);
  if (!/^(?:[\w-]+\.)?codeforces\.com$/.test(url.hostname)) return null;
  const path = url.pathname;
  const problem = parseProblemRoute(path);
  if (problem) {
    const facts = known?.problems.get(problem.key);
    const rating = facts?.rating ?? 0;
    const display = known ? ratingDisplayOf(known.settings, known.solved.has(problem.key)) : 'hidden';
    const shown = rating > 0 && display !== 'hidden';
    return {
      icon: 'problem',
      code: problem.key,
      name: facts?.name ?? (problem.kind === 'gym' ? 'Gym problem' : 'Problem'),
      ...(shown
        ? {
            after: display === 'color' ? () => ratingLevelChip(rating) : rating.toString(),
            afterKey: display === 'color' ? `level ${ratingLevelIndex(rating).toString()}` : rating.toString(),
          }
        : {}),
    };
  }
  const pathWithoutGroup = path.replace(/^\/group\/[^/]+(?=\/contest\/)/, '');
  const submission = /^\/(?:contest|gym|problemset)\/(?:submission\/)?(\d+)\/(?:submission\/)?(\d+)\/?$/.exec(
    pathWithoutGroup,
  );
  if (submission && path.includes('/submission/'))
    return { icon: 'submission', name: `Submission ${submission[2] ?? ''}`, after: `Contest ${submission[1] ?? ''}` };
  const contest = parseContestListRoute(pathWithoutGroup.replace(/\/standings\/?.*$/, ''));
  if (contest) {
    const fallback = `${contest.kind === 'gym' ? 'Gym' : 'Contest'} ${contest.contestId.toString()}`;
    const standings = path.includes('/standings');
    return {
      icon: 'contest',
      name: known?.contests.get(contest.contestId) ?? fallback,
      ...(standings ? { after: 'Standings' } : {}),
    };
  }
  const post = /^\/blog\/entry\/(\d+)\/?$/.exec(path)?.[1];
  if (post)
    return {
      icon: 'post',
      name: `Blog post ${post}`,
      after: url.hash.startsWith('#comment-') ? 'Comment' : 'Codeforces',
    };
  const handle = /^\/profile\/([\w.-]{1,40})\/?$/.exec(path)?.[1];
  return handle ? { icon: 'person', name: handle, after: 'Profile' } : null;
}

/** Describes the Codeforces links of notes, from what the browser holds. `onLearned` runs when that changes. */
export function createNoteLinks(onLearned: () => void): DescribeLink {
  let known: KnownNames | null = null;
  let reading = false;
  const wanted = new Set<number>();
  let readContests = 0;

  const read = async (): Promise<void> => {
    const handle = currentHandle();
    const [problemset, contestInfo, lists, summary, settings, gyms] = await Promise.all([
      peekProblemset(),
      peekContestInfo(),
      peekContestProblems([...wanted]),
      handle ? peekUserSummary(handle) : null,
      getSettings(),
      peekGymInfo([...wanted]),
    ]);
    const contests = new Map<number, string>();
    const problems = new Map<string, { name: string; rating: number }>();
    for (const contestId of wanted) {
      const list = lists.get(contestId);
      const name = contestInfo?.value[contestId]?.[2] ?? gyms[contestId]?.[2] ?? list?.name;
      if (name) contests.set(contestId, name);
      for (const { index, name: title, rating } of list?.problems ?? [])
        problems.set(`${contestId.toString()}${index}`, { name: title, rating });
    }
    for (const { key, contestId, name, rating } of problemset?.value ?? [])
      if (wanted.has(contestId)) problems.set(key, { name, rating });
    const solved = new Set(summary?.value.problems.filter((problem) => problem.solvedAt).map(({ key }) => key));
    known = { problems, contests, solved, settings };
  };

  // A long problem list is read only for a note that links to Codeforces, and once for all its links.
  const learn = (): void => {
    if (reading) return;
    reading = true;
    readContests = wanted.size;
    void read()
      .then(onLearned, () => undefined)
      .finally(() => {
        reading = false;
        if (wanted.size > readContests) learn();
      });
  };
  onSettingsChanged((settings) => {
    if (!known) return;
    known = { ...known, settings };
    onLearned();
  });

  return (href) => {
    const contestId = Number(/\/(?:contest|gym|problem)\/(\d+)/.exec(href)?.[1] ?? 0);
    const facts = describeCodeforcesLink(href, known);
    if (facts && contestId && !wanted.has(contestId)) {
      wanted.add(contestId);
      learn();
    }
    return facts;
  };
}
