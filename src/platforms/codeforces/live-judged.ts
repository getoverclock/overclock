import { browser } from 'wxt/browser';

import type { Submission } from '@/platforms/codeforces/api/types';
import type { LiveState, LiveSubmission } from '@/platforms/codeforces/live-submissions';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

/**
 * Writes API results into the followed submissions of `state`. Returns the ones that just finished with a rejection,
 * for the "View test" shortcut.
 */
export function applyJudged(state: LiveState, submissions: readonly Submission[], now: number): LiveSubmission[] {
  const failed: LiveSubmission[] = [];
  for (const judged of submissions) {
    const followed = state.subs[String(judged.id)];
    if (!followed || followed.doneAt) continue;
    followed.verdict = judged.verdict ?? '';
    followed.passed = judged.passedTestCount || 0;
    followed.ms = judged.timeConsumedMillis;
    // Floor, as Codeforces' status table writes it, so a patched row equals a reloaded one.
    followed.kb = Math.floor((judged.memoryConsumedBytes || 0) / 1024);
    if (judged.testset) followed.testset = judged.testset;
    if (judged.points !== undefined) followed.points = judged.points;
    followed.key = followed.key || `${String(judged.problem.contestId)}${judged.problem.index}`;
    followed.name = (followed.name ?? '') || judged.problem.name;
    followed.cid = judged.problem.contestId;
    if (judged.verdict && judged.verdict !== 'TESTING') {
      followed.doneAt = now;
      if (judged.verdict !== 'OK') failed.push({ ...followed });
    }
  }
  return failed;
}

/** Keeps the last rejection, which backs the "View test" shortcut on other pages. */
export async function rememberFailed(failed: readonly LiveSubmission[]): Promise<void> {
  const lastFail = failed.at(-1);
  if (lastFail) await browser.storage.local.set({ [STORAGE_KEYS.lastFail]: lastFail });
}
