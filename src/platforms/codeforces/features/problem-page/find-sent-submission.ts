import { sleep } from '@/core/async/sleep';
import { OutsideTextError } from '@/core/features/error-log';
import { callApi } from '@/platforms/codeforces/api/client';
import type { Submission } from '@/platforms/codeforces/api/types';
import { languageKey } from '@/platforms/codeforces/languages';

/** How long to look: a submission that Codeforces took late can need a few reads until it shows. */
const LOOK_FOR_MS = 20_000;
const BETWEEN_READS_MS = 5000;
/** A queue of calls or a server that does not answer can take longer. The person must not wait for that. */
const GIVE_UP_MS = 45_000;

/** What is known about a submit that got no clear answer. */
export interface LostSubmit {
  readonly contestId: number;
  readonly index: string;
  readonly handle: string;
  /** The compiler's name in the submit form. */
  readonly language: string;
  /** Earliest creation time in milliseconds that a submission of this press can have, on Codeforces' clock. */
  readonly notBefore: number;
  readonly knownIds: ReadonlySet<string>;
}

/** `unreachable`: the person's submissions could not be read, so nothing is known. */
export type SearchResult =
  { readonly kind: 'found'; readonly id: string } | { readonly kind: 'several' | 'absent' | 'unreachable' };

/** The number that tells two compilers of one language apart in both of Codeforces' lists of names. */
const compilerVersion = (name: string): string | undefined => /(?:\+\+|\b(?:java|python|pypy) )(\d+)/i.exec(name)?.[1];

/**
 * Whether `judged`, a compiler's name in a list of submissions ("C++23 (GCC 14-64, msys2)"), can be `chosen`, its name
 * in the submit form ("GNU G++23 14.2 (64 bit, msys2)"). Names that no rule knows do not count against a match.
 */
export function canBeSameCompiler(chosen: string, judged: string): boolean {
  const [chosenKey, judgedKey] = [languageKey(chosen), languageKey(judged)];
  if (chosenKey && judgedKey && chosenKey !== judgedKey) return false;
  const [chosenVersion, judgedVersion] = [compilerVersion(chosen), compilerVersion(judged)];
  return !chosenVersion || !judgedVersion || chosenVersion === judgedVersion;
}

/** The submissions that can be `lost`. */
export function submissionsThatFit(submissions: readonly Submission[], lost: LostSubmit): Submission[] {
  return submissions.filter(
    (submission) =>
      !lost.knownIds.has(String(submission.id)) &&
      submission.problem.contestId === lost.contestId &&
      submission.problem.index.toUpperCase() === lost.index.toUpperCase() &&
      // The API gives whole seconds, so it can name a moment up to a second before the submission.
      submission.creationTimeSeconds * 1000 > lost.notBefore - 1000 &&
      canBeSameCompiler(lost.language, submission.programmingLanguage),
  );
}

async function look(lost: LostSubmit, signal: AbortSignal): Promise<SearchResult> {
  const { contestId, handle } = lost;
  const end = Date.now() + LOOK_FOR_MS;
  for (;;) {
    let wasRead = false;
    try {
      const newest = await callApi(
        'contest.status',
        { contestId, handle, from: 1, count: 10 },
        { signal, askedBy: 'verdict' },
      );
      wasRead = true;
      const [first, ...others] = submissionsThatFit(newest, lost);
      if (first) return others.length ? { kind: 'several' } : { kind: 'found', id: String(first.id) };
    } catch (error) {
      // The API answered and has no such list, for example of a private group: more reads change nothing.
      if (error instanceof OutsideTextError) return { kind: 'unreachable' };
    }
    if (signal.aborted || Date.now() + BETWEEN_READS_MS > end) return { kind: wasRead ? 'absent' : 'unreachable' };
    await sleep(BETWEEN_READS_MS);
  }
}

/** Looks for a submit without a clear answer among the person's newest submissions of its contest. */
export async function findSentSubmission(lost: LostSubmit): Promise<SearchResult> {
  const limit = new AbortController();
  const giveUp = sleep(GIVE_UP_MS).then((): SearchResult => {
    limit.abort();
    return { kind: 'unreachable' };
  });
  return Promise.race([look(lost, limit.signal), giveUp]);
}
