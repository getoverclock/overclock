import type { LiveSubmission } from './live-submissions';
import { verdictStopsOnOneTest } from './verdicts';

/** What one row of Codeforces' status table shows now. */
export interface NativeRow {
  readonly id: string;
  /** The API verdict the text stands for: `''` in queue, `TESTING` while running, `UNKNOWN` for text not known. */
  readonly verdict: string;
  readonly waiting: boolean;
  /** The test number in the text, such as 5 in "Running on test 5"; 0 without one. */
  readonly test: number;
  /** The verdict is about the pretests alone. */
  readonly pretests: boolean;
  /** The points of a partial result. */
  readonly points?: number;
  readonly ms?: number;
  readonly kb?: number;
}

const TEXT_VERDICTS: readonly (readonly [RegExp, string])[] = [
  [/^Running/, 'TESTING'],
  [/^In queue/, ''],
  [/^Wrong answer/, 'WRONG_ANSWER'],
  [/^Time limit exceeded/, 'TIME_LIMIT_EXCEEDED'],
  [/^Memory limit exceeded/, 'MEMORY_LIMIT_EXCEEDED'],
  [/^Runtime error/, 'RUNTIME_ERROR'],
  [/^Idleness limit exceeded/, 'IDLENESS_LIMIT_EXCEEDED'],
  [/^Compilation error/, 'COMPILATION_ERROR'],
  [/^Skipped/, 'SKIPPED'],
  [/^Hacked/, 'CHALLENGED'],
  [/^Presentation error/, 'PRESENTATION_ERROR'],
  [/^Rejected/, 'REJECTED'],
  [/^Partial/, 'PARTIAL'],
  [/^(Denial of judgement|Judgement failed|Input preparation failed)/i, 'FAILED'],
];

function cellNumber(row: Element, selector: string): number | undefined {
  const match = /(\d+)/.exec(row.querySelector(selector)?.textContent ?? '');
  return match ? Number(match[1]) : undefined;
}

/**
 * Reads a status row. Codeforces rewrites the verdict cell from its push connection with bare verdict markup, so the
 * verdict comes from the text and the accepted class first. The attribute of a page load can be older than the text, and
 * decides only where the words are not English.
 */
export function readNativeRow(row: Element): NativeRow | null {
  const id = row.getAttribute('data-submission-id');
  const cell = row.querySelector('td.status-verdict-cell');
  if (!id || !cell) return null;
  const text = cell.textContent.replace(/\s+/g, ' ').trim();
  const waiting = cell.getAttribute('waiting') === 'true' || cell.querySelector('.verdict-waiting') !== null;
  const written = cell.querySelector('.submissionVerdictWrapper')?.getAttribute('submissionverdict');
  // A partial result has the look of an accepted one.
  const points = /^Partial result: (\d+(?:\.\d+)?)/.exec(text)?.[1];
  const test = Number(/тест\D*(\d+)|test (\d+)/i.exec(text)?.slice(1).find(Boolean) ?? 0);
  const unknownWords = waiting ? (test ? 'TESTING' : '') : !written || written === 'TESTING' ? 'UNKNOWN' : written;
  const verdict =
    cell.querySelector('.verdict-accepted') && !text.startsWith('Partial') && written !== 'PARTIAL'
      ? 'OK'
      : (TEXT_VERDICTS.find(([pattern]) => pattern.test(text))?.[1] ?? unknownWords);
  return {
    id,
    verdict,
    waiting,
    test,
    pretests: /pretest|претест/i.test(text),
    ...(points !== undefined && { points: Number(points) }),
    ms: cellNumber(row, '.time-consumed-cell'),
    kb: cellNumber(row, '.memory-consumed-cell'),
  };
}

/**
 * What a status row tells about a followed submission before the API does: the running test, or the verdict. `null`
 * when the row adds nothing. The running test never goes back.
 */
export function updateFromRow(followed: LiveSubmission, row: NativeRow, now: number): Partial<LiveSubmission> | null {
  if (followed.doneAt || row.verdict === 'UNKNOWN') return null;
  if (row.verdict === 'TESTING') {
    const passed = Math.max(0, row.test - 1);
    if (followed.verdict === 'TESTING' && passed <= followed.passed) return null;
    return {
      verdict: 'TESTING',
      passed: Math.max(passed, followed.passed),
      ...(row.pretests && { testset: 'PRETESTS' }),
    };
  }
  if (row.waiting || !row.verdict) return null;
  return {
    verdict: row.verdict,
    passed: verdictStopsOnOneTest(row.verdict) && row.test ? row.test - 1 : followed.passed,
    ...(row.ms === undefined ? {} : { ms: row.ms }),
    ...(row.kb === undefined ? {} : { kb: row.kb }),
    ...(row.points === undefined ? {} : { points: row.points }),
    ...(row.pretests || followed.testset ? { testset: row.pretests ? 'PRETESTS' : 'TESTS' } : {}),
    doneAt: now,
  };
}
