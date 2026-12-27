import type { RoundEndOf } from '@/platforms/codeforces/contest-clock';
import type { TrackedSubmission } from '@/platforms/codeforces/live-submissions';
import { isInParty } from '@/platforms/codeforces/party';
import { readNativeRow } from '@/platforms/codeforces/status-rows';
import { isGymContest } from '@/platforms/codeforces/submission-summary';

import type { FailedSubmission } from './failed-test-sheet';

/** The contest and problem index in a status page problem link such as `/contest/1932/problem/C`. */
export function problemFromLink(href: string): { contestId: number; index: string } {
  const match = /\/(\d+)\/problem\/(\w+)|\/problem\/(\d+)\/(\w+)/.exec(href);
  if (!match) return { contestId: 0, index: '' };
  return { contestId: Number(match[1] ?? match[3]), index: match[2] ?? match[4] ?? '' };
}

/**
 * Submissions the user just sent through Codeforces' own submit page: the newest status rows of `handle` that are
 * still waiting for a verdict. Only status and submissions pages have such rows.
 */
export function findWaitingSubmissions(handle: string, roundEndOf: RoundEndOf): Omit<TrackedSubmission, 'inline'>[] {
  if (!/\/(status|my)\b|\/submissions\//.test(location.pathname)) return [];
  const waiting: Omit<TrackedSubmission, 'inline'>[] = [];
  const ownList = /\/my\/?$/.test(location.pathname);
  const group = ownList ? /^\/group\/[^/]+\/contest\/\d+/.exec(location.pathname)?.[0] : undefined;
  for (const row of [...document.querySelectorAll('tr[data-submission-id]')].slice(0, 5)) {
    // The verdict cell says that it waits; in the queue it holds no wrapper yet.
    if (!isInParty(row.querySelector('.status-party-cell'), handle) || !readNativeRow(row)?.waiting) continue;
    const link = row.querySelector('td a[href*="/problem/"]');
    const href = link?.getAttribute('href') ?? '';
    const { contestId, index } = problemFromLink(href);
    waiting.push({
      id: row.getAttribute('data-submission-id') ?? '',
      key: `${contestId}${index}`,
      name: link?.textContent.trim() ?? '',
      href,
      cid: contestId,
      roundEndsAt: roundEndOf(contestId) ?? undefined,
      ...(ownList && { listPage: location.pathname }),
      ...(group && { base: group, byPage: true }),
    });
  }
  return waiting;
}

/**
 * The failed submission behind a judged verdict on a status or submission page, read from Codeforces' verdict
 * wrapper and the problem link in its row; `null` unless it failed on one numbered test outside a gym and a running
 * round, where Codeforces shows nobody the tests.
 */
export function failedSubmissionFromVerdict(wrapper: Element, roundEndOf: RoundEndOf): FailedSubmission | null {
  const verdict = wrapper.getAttribute('submissionverdict') ?? '';
  const id = wrapper.getAttribute('submissionid') ?? '';
  const row = wrapper.closest('tr[data-submission-id]');
  const native = row && readNativeRow(row);
  // The submission page has the same markup without a status row.
  const test =
    native?.test ??
    Number(
      wrapper.querySelector('.verdict-format-judged')?.textContent ?? /test (\d+)/i.exec(wrapper.textContent)?.[1] ?? 0,
    );
  const isOnPretests = native?.pretests ?? /pretest|претест/i.test(wrapper.textContent);
  if (!id || !test || isOnPretests || !/WRONG|TIME|RUNTIME|MEMORY|IDLENESS/.test(verdict)) return null;
  const { contestId, index } = problemFromLink(
    wrapper.closest('tr')?.querySelector('a[href*="/problem/"]')?.getAttribute('href') ?? '',
  );
  if (!contestId || isGymContest(contestId) || roundEndOf(contestId) !== null) return null;
  return { id, key: `${contestId}${index}`, cid: contestId, verdict, passed: test - 1 };
}
