/**
 * Response objects of the Codeforces API, as documented at https://codeforces.com/apiHelp/objects.
 * Only the fields Overclock reads are listed.
 */

export type Verdict =
  | 'FAILED'
  | 'OK'
  | 'PARTIAL'
  | 'COMPILATION_ERROR'
  | 'RUNTIME_ERROR'
  | 'WRONG_ANSWER'
  | 'PRESENTATION_ERROR'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'IDLENESS_LIMIT_EXCEEDED'
  | 'SECURITY_VIOLATED'
  | 'CRASHED'
  | 'INPUT_PREPARATION_CRASHED'
  | 'CHALLENGED'
  | 'SKIPPED'
  | 'TESTING'
  | 'REJECTED';

export type ParticipantType = 'CONTESTANT' | 'PRACTICE' | 'VIRTUAL' | 'MANAGER' | 'OUT_OF_COMPETITION';

export interface Problem {
  readonly contestId?: number;
  readonly problemsetName?: string;
  readonly index: string;
  readonly name: string;
  readonly type?: 'PROGRAMMING' | 'QUESTION';
  readonly points?: number;
  readonly rating?: number;
  readonly tags: readonly string[];
}

export interface ProblemStatistics {
  readonly contestId?: number;
  readonly index: string;
  readonly solvedCount: number;
}

export interface Member {
  readonly handle: string;
  readonly name?: string;
}

export interface Party {
  readonly contestId?: number;
  readonly members: readonly Member[];
  readonly participantType: ParticipantType;
  readonly teamId?: number;
  readonly teamName?: string;
  readonly ghost: boolean;
  readonly room?: number;
  readonly startTimeSeconds?: number;
}

export interface Submission {
  readonly id: number;
  readonly contestId?: number;
  readonly creationTimeSeconds: number;
  readonly relativeTimeSeconds?: number;
  readonly problem: Problem;
  readonly author: Party;
  readonly programmingLanguage: string;
  readonly verdict?: Verdict;
  readonly testset?: string;
  readonly passedTestCount: number;
  readonly timeConsumedMillis: number;
  readonly memoryConsumedBytes: number;
  readonly points?: number;
}

export interface RatingChange {
  readonly contestId: number;
  readonly contestName: string;
  readonly handle: string;
  readonly rank: number;
  readonly ratingUpdateTimeSeconds: number;
  readonly oldRating: number;
  readonly newRating: number;
}

export type ContestPhase = 'BEFORE' | 'CODING' | 'PENDING_SYSTEM_TEST' | 'SYSTEM_TEST' | 'FINISHED';

export interface Contest {
  readonly id: number;
  readonly name: string;
  readonly type: 'CF' | 'IOI' | 'ICPC';
  readonly phase: ContestPhase;
  readonly frozen: boolean;
  readonly durationSeconds: number;
  readonly startTimeSeconds?: number;
  readonly relativeTimeSeconds?: number;
}

export interface User {
  readonly handle: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly rating?: number;
  readonly maxRating?: number;
  readonly rank?: string;
  readonly maxRank?: string;
  readonly avatar?: string;
  readonly titlePhoto?: string;
  readonly friendOfCount?: number;
  readonly contribution?: number;
  readonly registrationTimeSeconds?: number;
  readonly lastOnlineTimeSeconds?: number;
  readonly organization?: string;
  readonly country?: string;
  readonly city?: string;
}

export interface ProblemsetProblems {
  readonly problems: readonly Problem[];
  readonly problemStatistics: readonly ProblemStatistics[];
}

/** Something that happened on a post: a comment, or a post published or edited when `comment` is absent. */
export interface RecentAction {
  readonly timeSeconds: number;
  readonly blogEntry?: { readonly id: number };
  readonly comment?: {
    readonly id: number;
    readonly creationTimeSeconds: number;
    readonly commentatorHandle: string;
  };
}

/**
 * Result type of each API method Overclock calls, keyed by method name. `contest.standings` is left out on purpose:
 * since April 2026 it refuses every request for a gym or for a part of a round's standings.
 */
export interface ApiMethods {
  recentActions: readonly RecentAction[];
  'user.status': readonly Submission[];
  'user.rating': readonly RatingChange[];
  'user.info': readonly User[];
  'user.friends': readonly string[];
  'user.ratedList': readonly User[];
  'problemset.problems': ProblemsetProblems;
  'contest.list': readonly Contest[];
  'contest.status': readonly Submission[];
}

export type ApiMethod = keyof ApiMethods;
