import { type SubmissionSummary, summarizeSubmissions } from '../submission-summary';
import type { Submission } from './types';

const BLOCK_ROWS = 50;
/** More new submissions than this many blocks hold cost less as one full read. */
const MAX_BLOCKS = 3;
const FULL_READ_AFTER_MS = 7 * 24 * 60 * 60_000;
/** A submission without a verdict for longer than this never gets one. */
const PENDING_FOR_SECONDS = 24 * 60 * 60;

/**
 * A submission summary as it is stored. The newest submissions stay apart in `recent` and out of the sums, because
 * their verdicts can still change; {@link summaryOf} adds them. An entry of an older build has no `recent`.
 */
export interface StoredSummary extends SubmissionSummary {
  /** Newest first. */
  readonly recent?: readonly Submission[];
  /** When the whole history was last read, in milliseconds. */
  readonly readInFullAt?: number;
}

/** Reads `count` submissions, newest first, beginning with the one at place `from`, which counts from 1. */
export type ReadSubmissions = (from: number, count: number) => Promise<readonly Submission[]>;

function isPending({ verdict, creationTimeSeconds }: Submission, nowMs: number): boolean {
  return (!verdict || verdict === 'TESTING') && nowMs / 1000 - creationTimeSeconds < PENDING_FOR_SECONDS;
}

/** Sums up `submissions`, on top of the older ones in `base`, and keeps the newest of them as they are. */
export function toStoredSummary(
  submissions: readonly Submission[],
  nowMs: number,
  base?: SubmissionSummary,
  readInFullAt = nowMs,
): StoredSummary {
  const sorted = submissions.toSorted((a, b) => b.id - a.id);
  const pending = sorted.findLastIndex((submission) => isPending(submission, nowMs)) + 1;
  const kept = Math.min(Math.max(BLOCK_ROWS, pending), BLOCK_ROWS * MAX_BLOCKS);
  return { ...summarizeSubmissions(sorted.slice(kept), base), recent: sorted.slice(0, kept), readInFullAt };
}

export function summaryOf(stored: StoredSummary): SubmissionSummary {
  return stored.recent ? summarizeSubmissions(stored.recent, stored) : stored;
}

/**
 * Brings a stored summary up to date with the newest submissions: one block of 50, and more only while no block
 * reached a known submission or one that had no verdict yet. Returns null when the whole history has to be read: after
 * 7 days, for an entry of an older build or without submissions, and when too much is new.
 */
export async function withNewSubmissions(
  stored: StoredSummary,
  read: ReadSubmissions,
  nowMs: number,
): Promise<StoredSummary | null> {
  const { recent, readInFullAt = 0 } = stored;
  if (!recent?.length || nowMs - readInFullAt >= FULL_READ_AFTER_MS) return null;
  const known = new Set(recent.map((submission) => submission.id));
  const oldestKnown = Math.min(...known);
  const oldestPending = Math.min(...recent.filter((submission) => isPending(submission, nowMs)).map(({ id }) => id));

  const rows = new Map<number, Submission>();
  for (let block = 0; block < MAX_BLOCKS; block++) {
    const part = await read(block * BLOCK_ROWS + 1, BLOCK_ROWS);
    for (const submission of part) rows.set(submission.id, submission);
    const oldestRead = Math.min(...rows.keys());
    const isEnd = part.length < BLOCK_ROWS;
    const reachesKnown = oldestRead <= oldestKnown || [...rows.keys()].some((id) => known.has(id));
    if (reachesKnown && (isEnd || oldestPending === Infinity || oldestRead <= oldestPending)) {
      // Rows older than every known one are in the sums already. A known row inside the answer's range that the
      // answer leaves out is gone from Codeforces.
      const merged = [
        ...[...rows.values()].filter(({ id }) => id >= oldestKnown),
        ...recent.filter(({ id }) => id < oldestRead),
      ];
      return toStoredSummary(merged, nowMs, stored, readInFullAt);
    }
    if (isEnd) return null;
  }
  return null;
}
