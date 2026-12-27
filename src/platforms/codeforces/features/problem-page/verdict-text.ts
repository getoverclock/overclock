import { VERDICT_CODES, VERDICT_LABELS, verdictStopsOnOneTest } from '@/platforms/codeforces/verdicts';

/** A verdict short enough for a chip in the page: the code of a rejection, for example "WA" or "CE"; else its label. */
export function verdictChipText(verdict: string): string {
  const shortInChip = verdictStopsOnOneTest(verdict) || verdict === 'COMPILATION_ERROR';
  return (shortInChip ? VERDICT_CODES[verdict] : undefined) ?? VERDICT_LABELS[verdict] ?? verdict;
}
