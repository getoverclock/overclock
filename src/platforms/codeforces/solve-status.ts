import { formatDate } from '@/core/format/time';

import type { ProblemProgress } from './submission-summary';

/** How far one person came on one problem: solved in the contest, solved later, tried only, or never tried. */
export type SolveState = 'contest' | 'later' | 'tried' | 'none';

type Solves = Pick<ProblemProgress, 'solvedAt' | 'contestSolve' | 'tries' | 'triesBeforeAc'>;

export function solveState(progress: Solves | undefined): SolveState {
  if (!progress) return 'none';
  if (!progress.solvedAt) return 'tried';
  return progress.contestSolve ? 'contest' : 'later';
}

/**
 * The state in words, such as "Upsolved Jan 18, 2024". With `person`, a handle or "you", it is a part of a sentence
 * that names them: "upsolved by you Jan 18, 2024".
 */
export function solveWords(progress: Solves | undefined, person?: string): string {
  const by = person ? ` by ${person}` : '';
  const state = solveState(progress);
  let words: string;
  if (!progress || state === 'none') words = `Not tried${by}`;
  else if (state === 'contest') words = `Solved in contest${by}`;
  else if (state === 'later') words = `Upsolved${by} ${formatDate(progress.solvedAt)}`;
  else words = `Tried ${progress.tries === 1 ? 'once' : `${String(progress.tries)} times`}${by}, not solved`;
  return person ? words.charAt(0).toLowerCase() + words.slice(1) : words;
}

/** The submissions a solved problem took, the accepted one included. */
export function solveTries({ triesBeforeAc }: Solves): string {
  return triesBeforeAc === 1 ? 'first try' : `${String(triesBeforeAc)} tries`;
}
