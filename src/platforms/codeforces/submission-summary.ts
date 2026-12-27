import { dayKey } from '@/core/format/time';

import type { ParticipantType, Problem, Submission } from './api/types';
import { isOnPretests } from './verdicts';

/** One letter per participant type, to keep the cached submission log small. */
export type ParticipantTypeCode = 'C' | 'V' | 'O' | 'P' | 'M';

const PARTICIPANT_TYPE_CODES: Readonly<Record<ParticipantType, ParticipantTypeCode>> = {
  CONTESTANT: 'C',
  VIRTUAL: 'V',
  OUT_OF_COMPETITION: 'O',
  PRACTICE: 'P',
  MANAGER: 'M',
};

/** Relative time Codeforces reports for submissions made outside a contest window. */
export const OUTSIDE_CONTEST_SECONDS = 2_147_483_647;

/**
 * One submission in compact form. It is stored in `chrome.storage.local` for every submission of a user, so it is a
 * tuple instead of an object.
 */
export type SubmissionLogEntry = readonly [
  contestId: number,
  index: string,
  verdict: string,
  createdAt: number,
  relativeTime: number,
  participantType: ParticipantTypeCode,
  passedTests: number,
  rating: number,
  isTeam: 0 | 1,
];

/** Everything one user did on one problem. */
export interface ProblemProgress {
  readonly key: string;
  readonly contestId: number | undefined;
  readonly index: string;
  readonly name: string;
  readonly rating: number;
  readonly tags: readonly string[];
  readonly problemsetName: string | undefined;
  /** Unix time of the first accepted submission, or 0. */
  solvedAt: number;
  tries: number;
  triesBeforeAc: number;
  lastAt: number;
  /** Id of the newest submission; unset in a stored summary of an older build. */
  lastId?: number;
  contestSolve: boolean;
  lastVerdict: string;
  /** The last verdict is about the pretests, so the full tests can still change it. */
  lastOnPretests?: boolean;
}

/** A user's submission history reduced to what the features need. */
export interface SubmissionSummary {
  readonly problems: ProblemProgress[];
  readonly verdicts: Record<string, number>;
  readonly languages: Record<string, number>;
  /** Days with a first solve, as `YYYY-MM-DD`. */
  readonly solveDays: string[];
  /** Problem keys the user submitted to as an official contestant. */
  readonly attemptedInContest: Record<string, true>;
  /** Submissions to regular (non-gym) contests, oldest first. */
  readonly log: SubmissionLogEntry[];
  /** Submissions to gym contests, oldest first. Apart from `log`, because the skill model reads only regular contests. */
  readonly gymLog: SubmissionLogEntry[];
  readonly totalSubmissions: number;
}

/** Identifies a problem across the problemset, contests, gyms and named problemsets, for example `1932C`. */
export function problemKey(problem: Pick<Problem, 'contestId' | 'problemsetName' | 'index'>): string {
  return `${problem.contestId?.toString() ?? problem.problemsetName ?? ''}${problem.index}`;
}

/** Gym contests have ids of 100000 and above. */
export function isGymContest(contestId: number): boolean {
  return contestId >= 100_000;
}

/**
 * Reduces a list of submissions, in any order, to a {@link SubmissionSummary}. With `older`, a summary of
 * submissions sent before all of these, it adds to that one, which stays as it is.
 */
export function summarizeSubmissions(submissions: readonly Submission[], older?: SubmissionSummary): SubmissionSummary {
  const byKey = new Map<string, ProblemProgress>(older?.problems.map((known) => [known.key, { ...known }]));
  const verdicts: Record<string, number> = { ...older?.verdicts };
  const languages: Record<string, number> = { ...older?.languages };
  const solveDays = new Set<string>(older?.solveDays);
  const sorted = submissions.toSorted((a, b) => a.creationTimeSeconds - b.creationTimeSeconds);
  const log: SubmissionLogEntry[] = [...(older?.log ?? [])];
  const gymLog: SubmissionLogEntry[] = [...(older?.gymLog ?? [])];
  const attemptedInContest: Record<string, true> = { ...older?.attemptedInContest };

  for (const submission of sorted) {
    const problem = submission.problem;
    const key = problemKey(problem);
    let progress = byKey.get(key);
    if (!progress) {
      progress = {
        key,
        contestId: problem.contestId,
        index: problem.index,
        name: problem.name,
        rating: problem.rating ?? 0,
        tags: problem.tags,
        problemsetName: problem.problemsetName,
        solvedAt: 0,
        tries: 0,
        triesBeforeAc: 0,
        lastAt: 0,
        contestSolve: false,
        lastVerdict: '',
      };
      byKey.set(key, progress);
    }
    progress.tries++;
    progress.lastAt = submission.creationTimeSeconds;
    progress.lastId = submission.id;
    progress.lastVerdict = submission.verdict ?? 'TESTING';
    if (isOnPretests(submission.testset)) progress.lastOnPretests = true;
    else delete progress.lastOnPretests;
    if (!progress.solvedAt) progress.triesBeforeAc++;
    const participantType = submission.author.participantType;
    if (submission.verdict === 'OK') {
      if (!progress.solvedAt) {
        progress.solvedAt = submission.creationTimeSeconds;
        solveDays.add(dayKey(submission.creationTimeSeconds));
      }
      if (participantType === 'CONTESTANT') progress.contestSolve = true;
    }
    if (submission.verdict) verdicts[submission.verdict] = (verdicts[submission.verdict] ?? 0) + 1;
    const language = submission.programmingLanguage;
    if (language) languages[language] = (languages[language] ?? 0) + 1;
    if (participantType === 'CONTESTANT') attemptedInContest[key] = true;

    if (problem.contestId) {
      (isGymContest(problem.contestId) ? gymLog : log).push([
        problem.contestId,
        problem.index,
        submission.verdict ?? 'TESTING',
        submission.creationTimeSeconds,
        submission.relativeTimeSeconds ?? OUTSIDE_CONTEST_SECONDS,
        PARTICIPANT_TYPE_CODES[participantType],
        submission.passedTestCount,
        problem.rating ?? 0,
        submission.author.members.length > 1 ? 1 : 0,
      ]);
    }
  }

  return {
    problems: [...byKey.values()],
    verdicts,
    languages,
    solveDays: [...solveDays],
    attemptedInContest,
    log,
    gymLog,
    totalSubmissions: (older?.totalSubmissions ?? 0) + submissions.length,
  };
}
