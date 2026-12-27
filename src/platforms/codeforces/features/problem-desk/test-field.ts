import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import {
  compareOutputLines,
  type LineTests,
  normalizeOutput,
  type SampleOutcome,
  type SampleTest,
} from '@/platforms/codeforces/sample-tests';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

const COPIED_ICON = ['M20 6 9 17l-5-5'];
const PASSED_ICON = COPIED_ICON;
const FAILED_ICON = ['M18 6 6 18', 'm6 6 12 12'];
const DIFFERENT_ICON = ['M5 9h14', 'M5 15h14', 'M16 4 8 20'];
const COPIED_MS = 1500;

/** The short name of a test: "Sample 1", or "Kept 12" for test 12 the user kept from a submission. */
export function testName(test: SampleTest, index: number): string {
  return test.kept ? `Kept ${test.kept.test}` : `Sample ${index + 1}`;
}

function copyButton(what: string, text: string): HTMLElement {
  let back: ReturnType<typeof setTimeout> | undefined;
  const button: HTMLElement = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--xs',
      type: 'button',
      'aria-label': `Copy ${what}`,
      'data-oc-works-alone': 'copy-test',
      onclick: () => {
        void navigator.clipboard.writeText(text).then(
          () => {
            button.replaceChildren(lineIcon(COPIED_ICON, 14), 'Copied');
          },
          () => {
            button.textContent = 'Not copied';
          },
        );
        clearTimeout(back);
        back = setTimeout(() => {
          button.textContent = 'Copy';
        }, COPIED_MS);
      },
    },
    'Copy',
  );
  return button;
}

export interface TestFieldOptions {
  /** "Input", "Expected" or "Your output". */
  readonly caption: string;
  /** The test's name before the caption, where no tab names it. */
  readonly test?: string;
  /** How the last run of the test ended, before its name. */
  readonly mark?: HTMLElement | null;
  readonly text: string;
  /** The test each line belongs to, for a sample that numbers its tests. */
  readonly lineTests?: LineTests;
  /** Index of the line that differs from the expected output. */
  readonly badLine?: number;
  /** Shows only this many lines. Copy still takes all of them. */
  readonly maxLines?: number;
}

/** One text of a test under its caption, with Copy. */
export function testField({ caption, test, mark, text, lineTests, badLine, maxLines }: TestFieldOptions): HTMLElement {
  return el('div', { class: 'oc-test-field' }, [
    el('div', { class: 'oc-test-field__head' }, [
      mark ?? null,
      test ? el('span', { class: 'oc-test-field__test' }, nameParts(test)) : null,
      el('span', { class: 'oc-test-field__caption' }, caption),
      copyButton(`${test ? `${test} ` : ''}${caption.toLowerCase()}`, text),
    ]),
    keepUntranslated(
      el(
        'div',
        { class: 'oc-test-field__text' },
        el('span', { class: 'oc-test-field__lines' }, drawLines(text, lineTests, badLine, maxLines)),
      ),
    ),
  ]);
}

/** "Sample 1" in two parts, because a narrow row of Desk shows only the number. */
function nameParts(name: string): (Node | string)[] {
  const [, word, number] = /^(\w+ )(\d+)$/.exec(name) ?? [];
  return word && number ? [el('span', { class: 'oc-test-field__word' }, word), number] : [name];
}

export const sameTest = (a: SampleTest, b: SampleTest): boolean =>
  a.input === b.input && a.output === b.output && a.kept?.from === b.kept?.from && a.kept?.test === b.kept?.test;

/** A tick, a cross or "not equal" for a finished test, a spinner for one that runs, and nothing before a run. */
export function outcomeMark(outcome: SampleOutcome | null | undefined, isRunning: boolean): HTMLElement | null {
  if (outcome)
    return el(
      'span',
      {
        class: `oc-tests__mark oc-tests__mark--${outcome.passed ? 'ok' : outcome.canBeRight ? 'maybe' : 'bad'}`,
        role: 'img',
        'aria-label': outcome.verdict,
      },
      lineIcon(outcome.passed ? PASSED_ICON : outcome.canBeRight ? DIFFERENT_ICON : FAILED_ICON, 14),
    );
  return isRunning ? el('i', { class: 'oc-spinner', role: 'img', 'aria-label': 'Running' }) : null;
}

/** The first line where the output leaves the expected one, counted from 0; `null` when they are equal. */
export function firstDifferentLine(expected: string, actual: string): number | null {
  const lines = compareOutputLines(expected, actual);
  const at = lines.findIndex((line) => !line.matches);
  if (at >= 0) return at;
  return lines.length < expected.split('\n').length ? lines.length : null;
}

/** What the output of a finished test adds to its fields: the output, and the line that differs, in one of the two. */
export function comparedFields(
  test: SampleTest,
  outcome: SampleOutcome | null,
): { readonly expected: Pick<TestFieldOptions, 'text' | 'badLine' | 'lineTests'>; readonly actual?: TestFieldOptions } {
  const plain = { text: test.output, lineTests: test.lineTests?.output };
  if (!outcome) return { expected: plain };
  if (outcome.crashed) return { expected: plain, actual: { caption: outcome.verdict, text: outcome.output } };
  const expected = normalizeOutput(test.output);
  const actual = normalizeOutput(outcome.output);
  const badLine = outcome.passed ? undefined : (firstDifferentLine(expected, actual) ?? undefined);
  // Output that stops early has no line to mark, so the first line it misses is marked in the expected one.
  const isMissing = badLine !== undefined && badLine >= actual.split('\n').length;
  return {
    expected: isMissing ? { text: expected, badLine } : plain,
    actual: { caption: 'Your output', text: actual, badLine },
  };
}

function drawLines(
  text: string,
  lineTests: LineTests | undefined,
  badLine: number | undefined,
  maxLines: number | undefined,
): (Node | string)[] {
  const all = text.replace(/\n$/, '').split('\n');
  const lines = maxLines === undefined ? all : all.slice(0, maxLines);
  if (lineTests?.length) {
    return lines.map((line, i) => {
      const number = lineTests[i];
      return el(
        'span',
        {
          class: 'oc-test-line',
          ...(number && { 'data-test': number }),
          ...(number && Number(number) % 2 === 1 && { 'data-oc-odd': '' }),
        },
        line,
      );
    });
  }
  if (badLine === undefined || badLine >= lines.length) return [lines.join('\n')];
  // Only the marked line is an element, so a long output stays two text nodes.
  const before = lines.slice(0, badLine).join('\n');
  const after = lines.slice(badLine + 1).join('\n');
  return [before, el('span', { class: 'oc-test-line oc-test-line--bad' }, lines[badLine] ?? ''), after].filter(
    (part) => part !== '',
  );
}

/** Lights the lines of the test under the pointer in the input and the output, as in the statement's own samples. */
export function pairTestLines(root: HTMLElement): void {
  const show = (number: string | undefined, box: Element | null): void => {
    for (const line of root.querySelectorAll('[data-oc-on]')) line.removeAttribute('data-oc-on');
    if (!number || !box) return;
    for (const line of box.querySelectorAll<HTMLElement>('.oc-test-line'))
      if (line.dataset.test === number) line.setAttribute('data-oc-on', '');
  };
  root.addEventListener('pointerover', (event) => {
    const line = event.target instanceof Element ? event.target.closest<HTMLElement>('.oc-test-line') : null;
    show(line?.dataset.test, line?.closest('[data-oc-test-pair]') ?? null);
  });
  root.addEventListener('pointerleave', () => {
    show(undefined, null);
  });
}
