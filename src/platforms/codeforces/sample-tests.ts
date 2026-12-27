import { logError } from '@/core/features/error-log';
import { type KeptTest, readKeptTests, updateKeptTests } from '@/platforms/codeforces/kept-tests';

const TEST_LINE = /^test-example-line-(\d+)$/;

/** One test to run: a page sample or a kept test. */
export interface SampleTest {
  readonly input: string;
  readonly output: string;
  readonly label?: string;
  readonly kept?: KeptTest;
  /** For a sample that numbers its tests: the test each line of the input and of the output belongs to. */
  readonly lineTests?: { readonly input: LineTests; readonly output: LineTests };
}

/** The number of the test each line belongs to; `null` for a line that all tests share. */
export type LineTests = readonly (string | null)[];

/** How one finished test ended. */
export interface SampleOutcome {
  readonly passed: boolean;
  /** "Passed", "Different from the sample" or the verdict of a run that failed. */
  readonly verdict: string;
  /** What the program printed; the verdict when it failed and printed nothing. */
  readonly output: string;
  /** True when the run itself failed, so its output is not compared. */
  readonly crashed: boolean;
  /** The output differs, and it can still be right: the problem takes several answers, or only the order differs. */
  readonly canBeRight?: true;
  readonly time: string;
}

/** A run of the samples as it goes on: every test with its outcome, `null` until it has one. */
export interface SampleRunReport {
  readonly phase: 'running' | 'finished' | 'stopped';
  readonly tests: readonly SampleTest[];
  readonly outcomes: readonly (SampleOutcome | null)[];
  /** Stops a run the user started by hand; a run that a submit waits for has its own Cancel. */
  readonly cancel?: () => void;
}

const runListeners = new Set<(report: SampleRunReport) => void>();

/** Calls `listener` at the start of every run of the samples, after each test, and at the end. */
export function onSampleRun(listener: (report: SampleRunReport) => void): () => void {
  runListeners.add(listener);
  return () => {
    runListeners.delete(listener);
  };
}

/** Tells every listener. One that fails is logged, because a submit can wait for this run. */
export function reportSampleRun(report: SampleRunReport): void {
  for (const listener of runListeners) {
    try {
      listener(report);
    } catch (error) {
      logError('problem-desk', error);
    }
  }
}

/** What Codeforces' custom test endpoint returns for a finished run. */
export interface CustomRunResult {
  readonly verdict?: string;
  readonly output?: string;
  readonly stat?: string | number;
}

/** One line of program output, and whether it matches the expected line. */
export interface OutputLine {
  readonly text: string;
  readonly matches: boolean;
}

/** Normalizes sample text the way the page shows it: no carriage returns, no trailing space, one final newline. */
export function normalizeSampleText(text: string): string {
  return text.replace(/\r/g, '').replace(/\s+$/, '') + '\n';
}

/** Output as the checker compares it: no blank lines around it and no trailing spaces. */
export function normalizeOutput(text: string): string {
  return text
    .trim()
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n');
}

/** Splits `actual` into lines and marks each one that differs from the same line of `expected`. */
export function compareOutputLines(expected: string, actual: string): OutputLine[] {
  const expectedLines = expected.split('\n');
  return actual
    .split('\n')
    .map((line, i) => ({ text: line, matches: line.trimEnd() === (expectedLines[i] ?? '').trimEnd() }));
}

/** What the page said when it was first read. The samples and the statement can be translated in the browser later. */
const textAtFirstRead = new WeakMap<HTMLElement, string>();
const rulesAtFirstRead = new WeakMap<Element, AnswerRules>();

function preText(pre: HTMLElement): string {
  const known = textAtFirstRead.get(pre);
  if (known !== undefined) return known;
  const lines = pre.querySelectorAll('.test-example-line');
  const text = normalizeSampleText(
    lines.length ? [...lines].map((line) => line.textContent).join('\n') : textWithLineBreaks(pre),
  );
  textAtFirstRead.set(pre, text);
  return text;
}

/** Not `innerText`: in a split layout the samples of the statement are not drawn, and it then skips every `<br>`. */
function textWithLineBreaks(pre: HTMLElement): string {
  const copy = pre.cloneNode(true) as HTMLElement;
  for (const lineBreak of copy.querySelectorAll('br')) lineBreak.replaceWith('\n');
  return copy.textContent;
}

/** The test a sample line belongs to, from Codeforces' `test-example-line-<n>` class; null for the shared line 0. */
export function sampleTestOf(line: Element): string | null {
  for (const name of line.classList) {
    const test = TEST_LINE.exec(name)?.[1];
    if (test && test !== '0') return test;
  }
  return null;
}

function lineTestsOf(pre: HTMLElement): LineTests {
  return [...pre.querySelectorAll('.test-example-line')].map(sampleTestOf);
}

/**
 * Why the samples cannot run: the run of Codeforces gives a program its input on standard input and nothing else.
 * `null` when they can.
 */
export function sampleRunObstacle(statement: ParentNode = document): string | null {
  const files = [...statement.querySelectorAll('.problem-statement .header :is(.input-file, .output-file)')].flatMap(
    (property) => /^\S+\.[a-z]{2,4}$/i.exec(property.lastChild?.textContent?.trim() ?? '')?.[0] ?? [],
  );
  if (files.length)
    return `This problem works with files (${files.join(', ')}). A sample run has standard input and output only.`;
  const isInteractive = [...statement.querySelectorAll('.problem-statement .section-title')].some((title) =>
    /^(?:interaction|interactor|взаимодействие|протокол взаимодействия)/i.test(title.textContent.trim()),
  );
  return isInteractive ? 'This problem is interactive, so the samples cannot run here.' : null;
}

/** The samples of the statement, in order. */
export function readPageSamples(): SampleTest[] {
  pageAnswerRules();
  return [...document.querySelectorAll('.sample-test')].flatMap((sample) => {
    const inputs = [...sample.querySelectorAll<HTMLElement>('.input pre')];
    const outputs = [...sample.querySelectorAll<HTMLElement>('.output pre')];
    return inputs.map((pre, i) => {
      const output = outputs[i];
      const lineTests = { input: lineTestsOf(pre), output: output ? lineTestsOf(output) : [] };
      return {
        input: preText(pre),
        output: output ? preText(output) : '',
        ...(lineTests.input.some((test) => test !== null) && { lineTests }),
      };
    });
  });
}

/** The samples on the page followed by the tests the user kept for this problem. */
export async function collectSampleTests(problemKey: string): Promise<SampleTest[]> {
  const kept = await readKeptTests(problemKey);
  return [
    ...readPageSamples(),
    ...kept.map((test) => ({
      input: test.input,
      output: test.answer,
      label: `Kept test ${test.test} from #${test.from}`,
      kept: test,
    })),
  ];
}

/** What the statement says about the answers it takes. */
export interface AnswerRules {
  readonly anyCase: boolean;
  /** The absolute or relative error that is still right; 0 when the statement names none. */
  readonly tolerance: number;
  readonly severalAnswers: boolean;
}

/** Reads the usual phrases of a Codeforces statement, in English or Russian. */
export function readAnswerRules(statement: string): AnswerRules {
  const text = statement.replace(/\s+/g, ' ');
  const allowsError = /absolute or relative error|relative or absolute error|абсолютн\S+ или относительн/i.test(text);
  const digits = /10 ?(?:\^ ?\{? ?)?[-−–] ?(\d+)/.exec(
    text.slice(text.search(/(relative|absolute) error|относительн/i)),
  );
  return {
    anyCase: /in any case\b|any case \(upper|case[- ]insensitive|any register|в любом регистре|любом регистре/i.test(
      text,
    ),
    tolerance: allowsError ? 10 ** -Number(digits?.[1] ?? 6) : 0,
    severalAnswers:
      /(print|output|find|report|choose) any\b|any of them|any valid|any (?:possible|correct|suitable|optimal) (?:answer|solution|one)|(?:multiple|several|many|more than one) (?:\S+ ){0,3}(?:answers|solutions|ways|optimal)|in any order|(?:выведите|вывести) любо|любой из них|в любом порядке|несколько (?:\S+ )?(?:ответов|решений)/i.test(
        text,
      ),
  };
}

function pageAnswerRules(): AnswerRules {
  const statement = document.querySelector('.problem-statement');
  if (!statement) return readAnswerRules('');
  const rules = rulesAtFirstRead.get(statement) ?? readAnswerRules(statement.textContent);
  rulesAtFirstRead.set(statement, rules);
  return rules;
}

function isCloseEnough(expected: string, actual: string, tolerance: number): boolean {
  if (!tolerance || !expected || !actual) return false;
  const [right, got] = [Number(expected), Number(actual)];
  // A hair more, because the sample itself is rounded.
  return Math.abs(right - got) <= tolerance * Math.max(1, Math.abs(right)) * 1.000001;
}

const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/**
 * Compares as the usual checkers of Codeforces do: word by word, whatever the spaces and line ends. Letter case and
 * small errors count only as far as the statement allows them. No sample can prove that another answer is wrong.
 */
function compareAnswers(expected: string, actual: string, rules: AnswerRules): 'same' | 'can-be-right' | 'different' {
  const [right, got] = [wordsOf(expected), wordsOf(actual)];
  const isRightWord = (word: string, i: number): boolean => {
    const wanted = right[i] ?? '';
    return (
      word === wanted ||
      (rules.anyCase && word.toLowerCase() === wanted.toLowerCase()) ||
      isCloseEnough(wanted, word, rules.tolerance)
    );
  };
  if (right.length === got.length && got.every(isRightWord)) return 'same';
  if (got.length && rules.severalAnswers) return 'can-be-right';
  const sorted = (words: readonly string[]): string =>
    words
      .map((word) => word.toLowerCase())
      .sort()
      .join(' ');
  return got.length && sorted(right) === sorted(got) ? 'can-be-right' : 'different';
}

/** Whether a finished run passed its test, and the words for how it ended. */
export function judgeSampleRun(
  test: SampleTest,
  run: CustomRunResult,
  rules: AnswerRules = pageAnswerRules(),
): SampleOutcome {
  const output = (run.output ?? '').replace(/\r/g, '');
  const crashed = !!run.verdict && !run.verdict.includes('OK');
  const answer = crashed ? 'different' : compareAnswers(test.output, output, rules);
  const passed = answer === 'same';
  return {
    passed,
    crashed,
    ...(answer === 'can-be-right' && { canBeRight: true }),
    verdict: crashed
      ? (run.verdict ?? '')
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/^./, (letter) => letter.toUpperCase())
      : passed
        ? 'Passed'
        : `Different from the ${test.kept ? 'expected answer' : 'sample'}`,
    output: crashed ? output || (run.verdict ?? '') : output,
    time: run.stat ? String(run.stat).replace(/\s+/g, ' ').slice(0, 60) : '',
  };
}

export async function forgetKeptTest(problemKey: string, kept: KeptTest): Promise<void> {
  await updateKeptTests(problemKey, (tests) =>
    tests.filter((test) => !(test.from === kept.from && test.test === kept.test)),
  );
}
