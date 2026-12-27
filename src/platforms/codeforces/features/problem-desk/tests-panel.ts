import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import {
  forgetKeptTest,
  type SampleOutcome,
  type SampleRunReport,
  type SampleTest,
} from '@/platforms/codeforces/sample-tests';

import { comparedFields, outcomeMark, pairTestLines, sameTest, testField, testName } from './test-field';

/** The line in the foot of the code box after a run. */
export function runSummary(outcomes: readonly (SampleOutcome | null)[]): string {
  const failed = outcomes.filter((outcome) => outcome && !outcome.passed && !outcome.canBeRight).length;
  const total = outcomes.length;
  const different = outcomes.filter((outcome) => outcome?.canBeRight).length;
  if (!failed && different) return `${different} of ${total} can be right`;
  if (failed) return `${failed} of ${total} ${total === 1 ? 'test' : 'tests'} failed`;
  return total === 1 ? 'The test passed' : `All ${total} tests passed`;
}

export interface TestsPanel {
  readonly root: HTMLElement;
  setTests(tests: readonly SampleTest[]): void;
  /** Draws a run of the samples as it goes on. */
  showRun(report: SampleRunReport): void;
  /** The code changed, so the marks of the last run are about older code. */
  markStale(): void;
}

/** The lower part of the right side in Bench: one tab per test, its input beside its expected output, then the run's. */
export function testsPanel(problemKey: string): TestsPanel {
  let tests: readonly SampleTest[] = [];
  let outcomes: readonly (SampleOutcome | null)[] = [];
  let selected = 0;
  let running = false;
  let isChosenInRun = false;
  let cancel: (() => void) | undefined;

  const tabs = el('div', { class: 'oc-tests__tabs', role: 'tablist', 'aria-label': 'Tests' });
  const fields = el('div', {
    class: 'oc-tests__fields',
    id: 'oc-tests-fields',
    role: 'tabpanel',
    'data-oc-test-pair': '',
  });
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
  const removeButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--xs',
      type: 'button',
      title: 'Stop running this kept test',
      hidden: true,
      onclick: byUser(() => {
        const kept = tests[selected]?.kept;
        if (kept) void forgetKeptTest(problemKey, kept);
      }),
    },
    'Remove',
  );
  const root = el('section', { class: 'oc oc-tests', 'aria-label': 'Tests' }, [
    el('div', { class: 'oc-tests__head' }, [tabs, removeButton, cancelButton]),
    fields,
  ]);
  pairTestLines(root);

  const drawFields = (): void => {
    const test = tests[selected];
    if (!test) {
      fields.replaceChildren();
      return;
    }
    const outcome = outcomes[selected] ?? null;
    const { expected, actual } = comparedFields(test, outcome);
    fields.toggleAttribute('data-oc-ran', outcome !== null);
    fields.replaceChildren(
      testField({ caption: 'Input', text: test.input, lineTests: test.lineTests?.input }),
      testField({ caption: 'Expected', ...expected }),
      ...(actual ? [testField(actual)] : []),
    );
  };

  const select = (index: number): void => {
    selected = Math.min(Math.max(index, 0), Math.max(tests.length - 1, 0));
    for (const [i, tab] of [...tabs.children].entries()) {
      tab.setAttribute('aria-selected', String(i === selected));
      tab.setAttribute('tabindex', i === selected ? '0' : '-1');
    }
    const tab = tabs.children[selected];
    if (tab instanceof HTMLElement) {
      fields.setAttribute('aria-labelledby', tab.id);
      const end = tab.offsetLeft - tabs.offsetLeft + tab.offsetWidth;
      if (tab.offsetLeft - tabs.offsetLeft < tabs.scrollLeft) tabs.scrollLeft = tab.offsetLeft - tabs.offsetLeft;
      else if (end > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = end - tabs.clientWidth + 32;
    }
    removeButton.hidden = running || !tests[selected]?.kept;
    drawFields();
  };

  const drawTabs = (): void => {
    const hadFocus = tabs.contains(document.activeElement);
    const scrolled = tabs.scrollLeft;
    tabs.replaceChildren(
      ...tests.map((test, i) =>
        el(
          'button',
          {
            class: 'oc-tests__tab',
            id: `oc-tests-tab-${i}`,
            type: 'button',
            role: 'tab',
            title: [test.label, outcomes[i]?.verdict, outcomes[i]?.time].filter(Boolean).join(', '),
            'aria-controls': 'oc-tests-fields',
            'data-oc-works-alone': 'test-tab',
            onclick: () => {
              isChosenInRun = running;
              select(i);
            },
          },
          [outcomeMark(outcomes[i], running), testName(test, i)],
        ),
      ),
    );
    tabs.scrollLeft = scrolled;
    cancelButton.hidden = !running || !cancel;
    select(selected);
    if (hadFocus) focusSelected();
  };
  const focusSelected = (): void => {
    const tab = tabs.children[selected];
    if (tab instanceof HTMLElement) tab.focus({ preventScroll: true });
  };

  tabs.addEventListener('keydown', (event) => {
    const last = tests.length - 1;
    const next = {
      ArrowLeft: selected === 0 ? last : selected - 1,
      ArrowRight: selected === last ? 0 : selected + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    isChosenInRun = running;
    select(next);
    focusSelected();
  });

  return {
    root,
    setTests(next) {
      const before = tests[selected];
      outcomes = next.map((test) => outcomes[tests.findIndex((old) => sameTest(old, test))] ?? null);
      tests = next;
      const kept = before ? next.findIndex((test) => sameTest(test, before)) : 0;
      selected = kept >= 0 ? kept : Math.min(selected, Math.max(next.length - 1, 0));
      drawTabs();
    },
    showRun(report) {
      if (!running && report.phase === 'running') isChosenInRun = false;
      running = report.phase === 'running';
      ({ tests, outcomes, cancel } = report);
      root.toggleAttribute('data-oc-stale', false);
      const firstFailed = outcomes.findIndex((outcome) => outcome && !outcome.passed);
      if (firstFailed >= 0 && !isChosenInRun) {
        selected = firstFailed;
        // Only the first failure moves the choice, not every report after it.
        isChosenInRun = running;
      }
      drawTabs();
    },
    markStale() {
      if (!running && outcomes.some(Boolean)) root.toggleAttribute('data-oc-stale', true);
    },
  };
}
