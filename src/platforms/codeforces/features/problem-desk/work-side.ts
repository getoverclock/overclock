import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { saveSplitRatio } from '@/platforms/codeforces/problem-layout';
import {
  forgetKeptTest,
  type SampleOutcome,
  type SampleRunReport,
  type SampleTest,
} from '@/platforms/codeforces/sample-tests';

import { comparedFields, outcomeMark, pairTestLines, sameTest, testField, testName } from './test-field';

/** A sample with more lines shows this many and a row that opens the rest. */
const FOLDED_LINES = 12;
/** Text up to this many columns fits beside the name and Copy, also in the narrowest side, so its card needs no head. */
const SLIM_COLUMNS = 16;
/** From this many lines on, all samples together are taller than the least height a person can drag them to. */
const LINES_OF_LEAST_HEIGHT = 4;

export interface DeskSamples {
  /** "Samples 2", or "No samples", and at the end of the row what the samples offer: Cancel, and the way down. */
  readonly label: HTMLElement;
  /** The samples and the kept tests, each with its input beside its output. */
  readonly list: HTMLElement;
  setTests(tests: readonly SampleTest[]): void;
  /** Marks each sample with the outcome of a run, and brings the first one that failed into view. */
  showRun(report: SampleRunReport): void;
  /** The code changed, so the marks of the last run are about older code. */
  markStale(): void;
}

const linesOf = (text: string): string[] => text.trimEnd().split('\n');
const lineCountOf = (test: SampleTest): number => Math.max(linesOf(test.input).length, linesOf(test.output).length);

const isSlim = (test: SampleTest): boolean =>
  [test.input, test.output].every((text) =>
    linesOf(text).every((line) => line.length <= SLIM_COLUMNS && !line.includes('\t')),
  );

/** The upper part of the right side in Desk. It copies the statement's samples, whose own block stays in the statement. */
export function deskSamples(problemKey: string): DeskSamples {
  let tests: readonly SampleTest[] = [];
  let outcomes: readonly (SampleOutcome | null)[] = [];
  let cards: HTMLElement[] = [];
  let isRunning = false;
  let scrolledAtStart = 0;
  let cancel: (() => void) | undefined;
  /** The long samples a person opened, which a run must not fold again. */
  const opened = new Set<string>();

  const heading = el('span', { class: 'oc-side-label__name', role: 'heading', 'aria-level': '2' });
  const cancelButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--xs',
      type: 'button',
      hidden: true,
      onclick: byUser(() => {
        cancel?.();
      }),
    },
    'Cancel',
  );
  const fitButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--xs oc-side-label__fit',
      type: 'button',
      title: 'Back to the automatic height: the samples first, the editor gets the rest',
      onclick: () => {
        saveSplitRatio('problemSamplesRatio', null);
      },
    },
    'Fit samples',
  );
  const moreButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--xs oc-side-label__more',
      type: 'button',
      'data-oc-works-alone': 'samples-below',
      onclick: () => {
        const end = list.getBoundingClientRect().bottom;
        const next = cards.find((card) => card.getBoundingClientRect().bottom > end + 1);
        if (next) list.scrollTop += next.getBoundingClientRect().top - list.getBoundingClientRect().top;
      },
    },
    'More below',
  );
  const label = el('div', { class: 'oc oc-side-label' }, [
    heading,
    el('span', { class: 'oc-side-label__column', 'aria-hidden': 'true' }, 'Input'),
    el('span', { class: 'oc-side-label__column', 'aria-hidden': 'true' }, 'Output'),
    el('span', { class: 'oc-side-label__tools' }, [cancelButton, moreButton, fitButton]),
  ]);
  const list = el('div', { class: 'oc oc-side-samples', role: 'region', 'aria-label': 'Samples' });
  pairTestLines(list);

  const drawCard = (index: number): HTMLElement => {
    const test = tests[index];
    if (!test) return el('div');
    const outcome = outcomes[index] ?? null;
    const lineCount = lineCountOf(test);
    const isFolded = lineCount > FOLDED_LINES && !opened.has(test.input);
    const maxLines = isFolded ? FOLDED_LINES : undefined;
    const { expected, actual } = comparedFields(test, outcome);
    const hasFailed = outcome !== null && !outcome.passed;
    const { kept } = test;
    const redraw = (): void => {
      const card = drawCard(index);
      cards[index]?.replaceWith(card);
      cards[index] = card;
    };
    return el(
      'div',
      {
        class: 'oc-side-sample',
        title: [test.label, outcome?.verdict, outcome?.time].filter(Boolean).join(', '),
        'data-oc-test-pair': '',
        ...(isSlim(test) && !hasFailed && { 'data-oc-slim': '' }),
        ...(hasFailed && { 'data-oc-failed': '' }),
      },
      [
        testField({
          caption: 'Input',
          test: testName(test, index),
          mark: outcomeMark(outcome, isRunning),
          text: test.input,
          lineTests: test.lineTests?.input,
          maxLines,
        }),
        testField({
          caption: hasFailed ? 'Expected' : 'Output',
          ...(hasFailed ? expected : comparedFields(test, null).expected),
          maxLines,
        }),
        hasFailed && actual ? testField(actual) : null,
        isFolded
          ? el(
              'button',
              {
                class: 'oc-side-sample__all',
                type: 'button',
                'data-oc-works-alone': 'sample-lines',
                onclick: () => {
                  opened.add(test.input);
                  redraw();
                },
              },
              `Show all ${lineCount} lines`,
            )
          : null,
        kept && hasFailed
          ? el(
              'button',
              {
                class: 'oc-side-sample__all',
                type: 'button',
                title: 'Stop running this kept test',
                onclick: byUser(() => {
                  void forgetKeptTest(problemKey, kept);
                }),
              },
              'Remove this kept test',
            )
          : null,
        el('div', { class: 'oc-side-sample__cut', 'aria-hidden': 'true' }),
      ],
    );
  };

  const drawAll = (): void => {
    heading.replaceChildren(
      ...(tests.length
        ? ['Samples', el('span', { class: 'oc-side-label__count' }, String(tests.length))]
        : ['No samples']),
    );
    label.toggleAttribute('data-oc-columns', tests.some(isSlim));
    const lineCount = tests.reduce((sum, test) => sum + lineCountOf(test), 0);
    list.toggleAttribute('data-oc-tall', lineCount >= LINES_OF_LEAST_HEIGHT);
    cards = tests.map((_, i) => drawCard(i));
    list.replaceChildren(...cards);
  };

  return {
    label,
    list,
    setTests(next) {
      outcomes = next.map((test) => outcomes[tests.findIndex((old) => sameTest(old, test))] ?? null);
      tests = next;
      drawAll();
    },
    showRun(report) {
      const before = { tests, outcomes, isRunning };
      isRunning = report.phase === 'running';
      ({ tests, outcomes, cancel } = report);
      if (isRunning && !before.isRunning) scrolledAtStart = list.scrollTop;
      cancelButton.hidden = !isRunning || !cancel;
      list.toggleAttribute('data-oc-stale', false);
      const isSameList =
        tests.length === before.tests.length &&
        tests.every((test, i) => sameTest(test, before.tests[i] ?? { input: '', output: '' }));
      if (!isSameList) drawAll();
      else
        for (const [i, card] of cards.entries()) {
          if (outcomes[i] === before.outcomes[i] && isRunning === before.isRunning) continue;
          cards[i] = drawCard(i);
          card.replaceWith(cards[i]);
        }
      const hadFailed = before.isRunning && before.outcomes.some((outcome) => outcome && !outcome.passed);
      const failed = cards[outcomes.findIndex((outcome) => outcome && !outcome.passed)];
      // Only the first failure moves the list, and not when the person scrolled it since the run began.
      if (!failed || hadFailed || list.scrollTop !== scrolledAtStart) return;
      const area = list.getBoundingClientRect();
      const card = failed.getBoundingClientRect();
      if (card.top < area.top || card.height > area.height) list.scrollTop += card.top - area.top;
      else if (card.bottom > area.bottom) list.scrollTop += card.bottom - area.bottom;
    },
    markStale() {
      if (!isRunning && outcomes.some(Boolean)) list.toggleAttribute('data-oc-stale', true);
    },
  };
}
