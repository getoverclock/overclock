import { el } from '@/core/dom/create-element';

import { lineIcon } from './line-icon';

const COPY_ICON = [
  'M8 8h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z',
  'M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3',
];
export const DONE_ICON = ['M20 6 9 17l-5-5'];

/** One test of a submission as Codeforces answers it. Long data ends with "...". */
export interface SubmissionTest {
  readonly number: number;
  readonly input: string;
  readonly answer: string;
  readonly output: string;
  readonly checker: string;
  readonly ms: number | undefined;
  readonly kb: number | undefined;
}

/** Codeforces cuts long tests after 510 characters and marks the cut with "...". */
function isCut(text: string): boolean {
  return text.endsWith('...');
}

/** Reads one test out of the answer of Codeforces, whose fields are `input#1`, `answer#1` and so on. */
export function readSubmissionTest(
  data: Readonly<Record<string, string | undefined>>,
  testNumber: number,
): SubmissionTest {
  const field = (name: string): string => (data[`${name}#${testNumber}`] ?? '').replace(/\r\n/g, '\n');
  const amount = (name: string): number | undefined => {
    const value = Number(data[`${name}#${testNumber}`] ?? NaN);
    return Number.isFinite(value) ? value : undefined;
  };
  const bytes = amount('memoryConsumed');
  return {
    number: testNumber,
    input: field('input'),
    answer: field('answer'),
    output: field('output'),
    checker: field('checkerStdoutAndStderr').trim(),
    ms: amount('timeConsumed'),
    kb: bytes === undefined ? undefined : bytes / 1024,
  };
}

/** True when Codeforces shows only the start of the input or of the answer. */
export function isTestCut(test: SubmissionTest): boolean {
  return isCut(test.input) || isCut(test.answer);
}

/**
 * The first line where the output differs from the answer, ignoring surrounding spaces; -1 when they match or when
 * the difference is in text Codeforces cut.
 */
export function firstDifferentLine(answer: string, output: string): number {
  const answerLines = answer.split('\n');
  const outputLines = output.split('\n');
  for (let i = 0; i < Math.max(answerLines.length, outputLines.length); i++) {
    const expected = answerLines[i] ?? '';
    const actual = outputLines[i] ?? '';
    if (expected.trim() !== actual.trim()) return isCut(expected) || isCut(actual) ? -1 : i;
  }
  return -1;
}

/** The token number in a checker message such as "wrong answer 1st numbers differ [3rd token]"; 0 without one. */
export function checkerTokenNumber(checkerOutput: string): number {
  return Number(/\[(\d+)(?:st|nd|rd|th) token\]/.exec(checkerOutput)?.[1]) || 0;
}

/** The number of whitespace separated tokens in `text`, not counting a trailing cut mark. */
export function countTokens(text: string): number {
  return text
    .replace(/\.\.\.$/, '')
    .split(/\s+/)
    .filter(Boolean).length;
}

/** A memory amount in kilobytes as Codeforces writes it: KB below 1 MB, else MB with one decimal. */
export function formatMemory(kb: number): string {
  return kb < 1024 ? `${Math.round(kb)} KB` : `${(kb / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
}

/** A block of test data: its name with Copy, then the text. `difference` marks the first different line. */
export function testDataBlock(
  label: string,
  text: string,
  difference?: { readonly line: number; readonly look: 'ok' | 'bad' },
): HTMLElement {
  const copyButton: HTMLButtonElement = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--xs',
      type: 'button',
      'data-oc-works-alone': 'copy-failed-test',
      onclick: () => {
        void navigator.clipboard.writeText(text.replace(/\.\.\.$/, ''));
        copyButton.replaceChildren(lineIcon(DONE_ICON, 14), 'Copied');
      },
    },
    [lineIcon(COPY_ICON, 14), 'Copy'],
  );
  return el('section', { class: 'oc-test-code', 'aria-label': label }, [
    el('div', { class: 'oc-test-code__head' }, [label, copyButton]),
    el(
      'pre',
      { class: 'oc-test-code__text' },
      text
        // The line end after the last line is no line of its own.
        .replace(/\n$/, '')
        .split('\n')
        .map((line, i) =>
          el(
            'span',
            { class: 'oc-test-code__line' + (difference?.line === i ? ` is-diff-${difference.look}` : '') },
            line + '\n',
          ),
        ),
    ),
  ]);
}

/** Where a failed test differs, when the data that Codeforces shows can tell. */
export function differenceNote(test: SubmissionTest): HTMLElement | null {
  const line = firstDifferentLine(test.answer, test.output);
  if (line >= 0) return el('p', { class: 'oc-test-note' }, `First different line: ${line + 1}.`);
  const tokenNumber = checkerTokenNumber(test.checker);
  const shownTokens = countTokens(test.answer);
  if (!isTestCut(test) || tokenNumber <= shownTokens) return null;
  return el(
    'p',
    { class: 'oc-test-note' },
    `The difference is at token ${tokenNumber}, past the ${shownTokens} tokens Codeforces shows.`,
  );
}

/** Says that the data of a test is not whole. */
export function cutNote(test: SubmissionTest): HTMLElement | null {
  if (!isTestCut(test)) return null;
  return el(
    'p',
    { class: 'oc-test-note is-warn' },
    'Codeforces shows only the first 510 characters of this test. The rest is cut, marked "...".',
  );
}
