/** Human-readable verdict names, keyed by the Codeforces API verdict. */
export const VERDICT_LABELS: Readonly<Record<string, string>> = {
  OK: 'Accepted',
  WRONG_ANSWER: 'Wrong answer',
  TIME_LIMIT_EXCEEDED: 'Time limit exceeded',
  MEMORY_LIMIT_EXCEEDED: 'Memory limit exceeded',
  RUNTIME_ERROR: 'Runtime error',
  COMPILATION_ERROR: 'Compilation error',
  IDLENESS_LIMIT_EXCEEDED: 'Idleness limit exceeded',
  CHALLENGED: 'Hacked',
  SKIPPED: 'Skipped',
  PARTIAL: 'Partial',
  TESTING: 'Running',
  PRESENTATION_ERROR: 'Presentation error',
  FAILED: 'Failed',
  REJECTED: 'Rejected',
  SECURITY_VIOLATED: 'Security violated',
  CRASHED: 'Judgement failed',
  INPUT_PREPARATION_CRASHED: 'Input preparation failed',
};

/** The code of each verdict, at most 4 characters, as Codeforces users write it: "AC", "WA", "TLE". */
export const VERDICT_CODES: Readonly<Record<string, string>> = {
  OK: 'AC',
  WRONG_ANSWER: 'WA',
  TIME_LIMIT_EXCEEDED: 'TLE',
  MEMORY_LIMIT_EXCEEDED: 'MLE',
  RUNTIME_ERROR: 'RE',
  COMPILATION_ERROR: 'CE',
  IDLENESS_LIMIT_EXCEEDED: 'ILE',
  PRESENTATION_ERROR: 'PE',
  CHALLENGED: 'HACK',
  SKIPPED: 'SKIP',
  PARTIAL: 'PART',
  FAILED: 'FAIL',
  REJECTED: 'REJ',
};

const VERDICTS_WITH_FAILED_TEST = new Set([
  'WRONG_ANSWER',
  'TIME_LIMIT_EXCEEDED',
  'RUNTIME_ERROR',
  'MEMORY_LIMIT_EXCEEDED',
  'IDLENESS_LIMIT_EXCEEDED',
]);

/** True for a verdict that stops on one test, so its text names the test and the test can be shown. */
export function verdictStopsOnOneTest(verdict: string): boolean {
  return VERDICTS_WITH_FAILED_TEST.has(verdict);
}

/** The API's name for the short tests of a running round. The full tests follow after the round. */
const PRETESTS = 'PRETESTS';

/** True when all that is known is the result of the pretests, so the full tests can still fail the code. */
export function isOnPretests(testset: string | undefined): boolean {
  return testset === PRETESTS;
}

/** True once nothing but a hack can take this verdict back. */
export function isFinalAccept(verdict: string | undefined, testset: string | undefined): boolean {
  return verdict === 'OK' && !isOnPretests(testset);
}

/** A verdict as far as it is known to be judged. */
export interface JudgedVerdict {
  readonly verdict: string;
  readonly passed: number;
  readonly testset?: string | undefined;
  readonly points?: number | undefined;
}

/**
 * The text of a judged submission: "Accepted", "Pretests passed" while the full tests are still to come, or the
 * verdict with the failing test, such as "Wrong answer on test 3".
 */
export function judgedVerdictText({ verdict, passed, testset, points }: JudgedVerdict): string {
  if (verdict === 'OK') return isOnPretests(testset) ? 'Pretests passed' : 'Accepted';
  if (verdict === 'PARTIAL' && points !== undefined) return `Partial result: ${points} points`;
  const label = VERDICT_LABELS[verdict] ?? verdict;
  return verdictStopsOnOneTest(verdict) ? `${label} on ${testWord(testset)} ${passed + 1}` : label;
}

/** The text of a submission not judged yet: "Running on test 4" while Codeforces tests it, else "In queue". */
export function pendingVerdictText({
  verdict,
  passed,
  testset,
}: Omit<JudgedVerdict, 'verdict'> & { readonly verdict: string | undefined }): string {
  return verdict === 'TESTING' ? `Running on ${testWord(testset)} ${passed + 1}` : 'In queue';
}

const testWord = (testset: string | undefined): string => (isOnPretests(testset) ? 'pretest' : 'test');
