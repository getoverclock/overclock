import type { LiveSubmission } from '@/platforms/codeforces/live-submissions';
import { parseProblemRoute } from '@/platforms/codeforces/page-routes';
import { NO_ROW_STATUS_ATTRIBUTE } from '@/platforms/codeforces/skin/adapters/contest-problem-columns';
import { redrawProblemTile } from '@/platforms/codeforces/skin/adapters/problem-id-tiles';

/** Codeforces does not count these as a try of the problem. */
const NOT_A_TRY = /COMPILATION_ERROR|SKIPPED|REJECTED|SECURITY_VIOLATED|CRASHED/;

/**
 * Gives the row of the judged problem, in each open list, the class Codeforces would give it after a reload. A solved
 * row stays solved. In Classic the page stays as Codeforces sent it.
 */
export function markJudgedRow(submission: Pick<LiveSubmission, 'key' | 'verdict'>): void {
  if (!document.documentElement.hasAttribute('data-oc-ds')) return;
  const { key, verdict } = submission;
  if (!verdict || NOT_A_TRY.test(verdict)) return;
  for (const link of document.querySelectorAll<HTMLAnchorElement>('table.problems td.id > a')) {
    if (parseProblemRoute(link.pathname)?.key !== key) continue;
    const row = link.closest('tr');
    if (!row || row.classList.contains('accepted-problem')) continue;
    row.classList.toggle('accepted-problem', verdict === 'OK');
    row.classList.toggle('rejected-problem', verdict !== 'OK');
    row.closest('table')?.removeAttribute(NO_ROW_STATUS_ATTRIBUTE);
    redrawProblemTile(link);
  }
}
