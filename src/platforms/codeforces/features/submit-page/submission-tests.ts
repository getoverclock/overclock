import { el } from '@/core/dom/create-element';
import { popupTestVerdict, testFact, verdictChip } from '@/platforms/codeforces/skin/adapters/codeforces-popups';
import { readSubmissionData, SubmissionReadLimitError } from '@/platforms/codeforces/submission-source';
import {
  cutNote,
  differenceNote,
  firstDifferentLine,
  formatMemory,
  readSubmissionTest,
  testDataBlock,
} from '@/platforms/codeforces/ui/test-blocks';

/** With more tests than this, a passed test shows only its head line until the person opens it. */
const MOST_TESTS_ALL_OPEN = 10;
const SECTION_ID = 'oc-submission-tests';

type SubmissionData = Readonly<Record<string, string | undefined>>;

/** The numbers of the tests in an answer of Codeforces, lowest first. */
export function testNumbers(data: SubmissionData): number[] {
  const numbers = Object.keys(data).map((key) => Number(/^(?:accepted|verdict|input)#(\d+)$/.exec(key)?.[1] ?? NaN));
  return [...new Set(numbers.filter((number) => Number.isFinite(number)))].sort((a, b) => a - b);
}

function hasFailed(data: SubmissionData, testNumber: number): boolean {
  if (data[`rejected#${testNumber}`] === 'true') return true;
  const verdict = data[`verdict#${testNumber}`];
  return !!verdict && verdict !== 'OK' && data[`accepted#${testNumber}`] !== 'true';
}

/** The data of one test in the blocks of the failed test sheet. Blocks without text are left out. */
function testBody(data: SubmissionData, testNumber: number, outputLabel: string): HTMLElement[] {
  const test = readSubmissionTest(data, testNumber);
  const isFailed = hasFailed(data, testNumber);
  // An accepted output may differ from the answer, because many problems have several right ones.
  const line = isFailed ? firstDifferentLine(test.answer, test.output) : -1;
  const diagnostics = (data[`diagnostics#${testNumber}`] ?? '').trim();
  const hasOutput = !!test.output.trim();
  return [
    el(
      'div',
      { class: 'oc-submission-test__data' },
      [
        test.input.trim() ? testDataBlock('Input', test.input) : null,
        test.answer.trim() ? testDataBlock('Expected', test.answer, { line, look: 'ok' }) : null,
        hasOutput ? testDataBlock(outputLabel, test.output, { line, look: 'bad' }) : null,
      ].filter((block) => block !== null),
    ),
    test.checker ? testDataBlock('Checker comment', test.checker) : null,
    diagnostics ? testDataBlock('Diagnostics', diagnostics) : null,
    isFailed && hasOutput ? differenceNote(test) : null,
    isFailed && !hasOutput && test.answer.trim()
      ? el('p', { class: 'oc-test-note' }, 'Codeforces shows no output for this test.')
      : null,
    cutNote(test),
  ].filter((part) => part !== null);
}

function testPanel(data: SubmissionData, testNumber: number, isOpen: boolean, outputLabel: string): HTMLElement {
  const { ms, kb } = readSubmissionTest(data, testNumber);
  const verdict = popupTestVerdict(data[`verdict#${testNumber}`] ?? '');
  const panel = el('details', { class: 'oc-submission-test' }, [
    el('summary', { class: 'oc-submission-test__head' }, [
      el('span', { class: 'oc-submission-test__title' }, `Test ${testNumber}`),
      verdict.text ? verdictChip(verdict.text, verdict.look) : null,
      ms === undefined ? null : testFact('Time', `${ms} ms`),
      kb === undefined ? null : testFact('Memory', formatMemory(kb)),
    ]),
  ]);
  // Drawn on the first opening, so a list of hundreds of tests opens at once.
  const draw = (): void => {
    if (panel.childElementCount === 1) panel.append(...testBody(data, testNumber, outputLabel));
  };
  panel.addEventListener('toggle', () => {
    if (panel.open) draw();
  });
  if (isOpen) {
    draw();
    panel.open = true;
  }
  return panel;
}

/**
 * The switch that opens the tests of a submission under its source and closes them again. Overclock asks Codeforces
 * for the data that its own link "Click to see test details" asks for, once, at the first opening. `nativeTests` is the
 * place of the tests of Codeforces, which a look that draws the switch hides.
 */
export function submissionTestsSwitch(submissionId: string, nativeTests: Element, isOwn: boolean): HTMLButtonElement {
  let state: 'empty' | 'loading' | 'loaded' = 'empty';
  let scrollBefore = 0;
  let firstFailed: HTMLElement | undefined;

  const summary = el('span', { class: 'oc-submission-tests__summary', role: 'status' });
  const list = el('div', { class: 'oc-submission-tests__list' });
  const hide = el(
    'button',
    {
      class: 'oc-button oc-button--sm',
      type: 'button',
      onclick: () => {
        close();
        window.scrollTo({ top: scrollBefore, behavior: 'instant' });
        openSwitch.focus({ preventScroll: true });
      },
    },
    'Hide tests',
  );
  const section = el(
    'section',
    { class: 'oc oc-submission-tests', id: SECTION_ID, 'aria-label': 'Tests', hidden: true },
    [
      el('div', { class: 'oc-submission-tests__bar' }, [
        el('h3', { class: 'oc-submission-tests__title' }, 'Tests'),
        summary,
        hide,
      ]),
      list,
    ],
  );
  const openSwitch: HTMLButtonElement = el(
    'button',
    {
      class: 'oc-button oc-button--sm',
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': SECTION_ID,
      onclick: () => {
        if (section.hidden) open();
        else close();
      },
    },
    'Show tests',
  );

  function show(target: HTMLElement): void {
    target.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  function open(): void {
    scrollBefore = window.scrollY;
    section.hidden = false;
    openSwitch.setAttribute('aria-expanded', 'true');
    openSwitch.textContent = 'Hide tests';
    if (state === 'empty') void load();
    show(firstFailed ?? section);
    hide.focus({ preventScroll: true });
  }

  function close(): void {
    section.hidden = true;
    openSwitch.setAttribute('aria-expanded', 'false');
    openSwitch.textContent = 'Show tests';
  }

  function draw(data: SubmissionData): void {
    const numbers = testNumbers(data);
    const failed = numbers.find((testNumber) => hasFailed(data, testNumber));
    if (!numbers.length) {
      summary.textContent = 'Codeforces shows no tests of this submission.';
      return;
    }
    const count = numbers.length === 1 ? '1 test' : `${numbers.length} tests`;
    summary.textContent = failed === undefined ? count : `${count}, test ${failed} failed`;
    const outputLabel = isOwn ? 'Your output' : 'Output';
    const panels = numbers.map((testNumber) =>
      testPanel(data, testNumber, numbers.length <= MOST_TESTS_ALL_OPEN || hasFailed(data, testNumber), outputLabel),
    );
    firstFailed = failed === undefined ? undefined : panels[numbers.indexOf(failed)];
    list.replaceChildren(...panels);
  }

  async function load(): Promise<void> {
    state = 'loading';
    summary.textContent = 'Loading the tests from Codeforces';
    list.replaceChildren(el('div', { class: 'oc-skeleton', style: { height: '240px' } }));
    try {
      const data = await readSubmissionData(submissionId);
      const scrollAtAnswer = window.scrollY;
      const isAtTests = Math.abs(section.getBoundingClientRect().top) < window.innerHeight;
      list.replaceChildren();
      draw(data);
      state = 'loaded';
      // The switch only shows and hides what is here, so it goes on after an update of the extension.
      for (const part of [openSwitch, section]) part.setAttribute('data-oc-works-alone', 'submission-tests');
      if (section.hidden) return;
      // A person who scrolled away while Codeforces was slow stays where they are.
      if (isAtTests) show(firstFailed ?? section);
      else window.scrollTo({ top: scrollAtAnswer, behavior: 'instant' });
    } catch (error) {
      state = 'empty';
      const isLimit = error instanceof SubmissionReadLimitError;
      summary.textContent = isLimit ? error.message : 'Codeforces did not answer, so there are no tests to show.';
      list.replaceChildren(
        ...(isLimit
          ? []
          : [
              el(
                'button',
                {
                  class: 'oc-button oc-button--sm',
                  type: 'button',
                  onclick: () => {
                    hide.focus({ preventScroll: true });
                    void load();
                  },
                },
                'Try again',
              ),
            ]),
      );
    }
  }

  nativeTests.before(section);
  return openSwitch;
}
