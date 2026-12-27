import {
  hasRunFacts,
  type LiveState,
  type LiveSubmission,
  unknownState,
} from '@/platforms/codeforces/live-submissions';
import { noticedVerdict } from '@/platforms/codeforces/verdict-notice';
import { type VerdictSound, verdictSound } from '@/platforms/codeforces/verdict-sound';
import { judgedVerdictText, pendingVerdictText } from '@/platforms/codeforces/verdicts';

/** The pill text: "In queue", "Running on test 4", "Accepted", "Pretests passed" or "Wrong answer on test 3". */
export function liveStatusText(submission: LiveSubmission, state: Pick<LiveState, 'isSilent'> | null = null): string {
  const noticed = noticedVerdict(submission);
  if (noticed) return judgedVerdictText(noticed);
  const unknown = unknownState(submission, state);
  if (unknown) return unknown === 'silent' ? 'Cannot get the verdict now' : 'No verdict shown yet';
  return submission.doneAt ? judgedVerdictText(submission) : pendingVerdictText(submission);
}

/** The pill facts: "2294C Problem · 46 ms · 2 MB", the passed tests while testing, no time or memory without a run. */
export function liveFactsText(submission: LiveSubmission): string {
  const done = !!submission.doneAt;
  const ran = hasRunFacts(submission);
  return [
    [submission.key || `#${submission.id}`, submission.name].filter(Boolean).join(' '),
    !done && submission.verdict === 'TESTING' && !noticedVerdict(submission) ? `${submission.passed} passed` : null,
    ran && submission.ms !== undefined ? `${submission.ms} ms` : null,
    ran && submission.kb ? `${Math.round(submission.kb / 1024)} MB` : null,
  ]
    .filter((fact) => fact !== null)
    .join(' · ');
}

/**
 * The sound for a submission judged since `previous`, or `null`. The submit box plays the sound of the submission it
 * shows.
 */
export function newVerdictSound(
  previous: LiveSubmission | undefined,
  current: LiveSubmission,
  shownInBox: boolean,
): VerdictSound | null {
  if (!current.doneAt || !previous || previous.doneAt || shownInBox) return null;
  return verdictSound(current.verdict);
}
