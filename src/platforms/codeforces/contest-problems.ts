import { whenDocumentReady } from '@/core/dom/document-ready';
import { readNativeStars, rememberFavourites } from '@/platforms/codeforces/api/favourites';
import { peekProblemset, type ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import {
  type ContestProblem,
  listedContestProblems,
  rememberContestOfPage,
} from '@/platforms/codeforces/contest-page-facts';
import { readCodeforcesPage } from '@/platforms/codeforces/page-read';
import type { ProblemRoute } from '@/platforms/codeforces/page-routes';
import { currentHandle } from '@/platforms/codeforces/session';

/** The problems of contest `contestId` in index order, so that B1 comes before B2 and both before C. */
export function orderContestProblems(
  problems: readonly ProblemsetProblem[],
  contestId: number,
): readonly ProblemsetProblem[] {
  return problems
    .filter((candidate) => candidate.contestId === contestId)
    .sort((a, b) => a.index.localeCompare(b.index, undefined, { numeric: true }));
}

/** The contest page's list, read at most once per page view and shared by the head, the Zen letters and the keys. */
let contestPageRead: { readonly href: string; readonly problems: Promise<readonly ContestProblem[]> } | null = null;

/**
 * The problems of the contest around the problem page's `problem`, in order: from the cached problemset, else from the
 * contest page the sidebar links to (a running round, gym and group problems, and a profile that has not loaded the
 * problemset yet). Empty when neither lists the problem. With `mayReadPage` false it never asks Codeforces.
 */
export async function contestProblems(
  problem: Pick<ProblemRoute, 'contestId' | 'index'>,
  mayReadPage = true,
): Promise<readonly ContestProblem[]> {
  const holdsProblem = (list: readonly ContestProblem[]): boolean =>
    list.some((candidate) => candidate.index === problem.index);
  const cached = orderContestProblems((await peekProblemset())?.value ?? [], problem.contestId);
  if (holdsProblem(cached)) return cached;
  if (!mayReadPage) return [];
  await whenDocumentReady();
  const href = document.querySelector<HTMLAnchorElement>('#sidebar .rtable th a')?.href;
  if (!href) return [];
  const read = contestPageRead?.href === href ? contestPageRead : { href, problems: readContestPage(href) };
  contestPageRead = read;
  try {
    const listed = await read.problems;
    return holdsProblem(listed) ? listed : [];
  } catch {
    // The next key press may try again. Another caller may have started that read already.
    if (contestPageRead === read) contestPageRead = null;
    return [];
  }
}

/** The problems listed on a contest page, in the page's order. Rejects when the answer lists none. */
async function readContestPage(href: string): Promise<readonly ContestProblem[]> {
  const seenAt = Date.now();
  const page = new DOMParser().parseFromString(
    await readCodeforcesPage(href, 'class="problems"', { askedBy: 'view' }),
    'text/html',
  );
  // The page also lists the stars, which saves the Save button its own read of the same page.
  const handle = currentHandle();
  if (handle) await rememberFavourites(handle, readNativeStars(page), seenAt);
  await rememberContestOfPage(page, new URL(href).pathname);
  const problems = listedContestProblems(page);
  if (!problems.length) throw new Error('the contest page lists no problems');
  return problems;
}
