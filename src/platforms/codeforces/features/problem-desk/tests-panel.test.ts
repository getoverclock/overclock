import type { SampleOutcome, SampleTest } from '@/platforms/codeforces/sample-tests';

import { firstDifferentLine } from './test-field';
import { runSummary, type TestsPanel, testsPanel } from './tests-panel';

const kept = { input: '9\n', answer: '81\n', from: 310227741, test: 12, at: 1 };
const TESTS: readonly SampleTest[] = [
  { input: '1\n', output: '1\n' },
  { input: '2\n', output: '4\n5\n6\n' },
  { input: '9\n', output: '81\n', label: 'Kept test 12 from #310227741', kept },
];
const passed: SampleOutcome = { passed: true, crashed: false, verdict: 'Passed', output: '1\n', time: '15 ms' };
const failed: SampleOutcome = {
  passed: false,
  crashed: false,
  verdict: 'Different from the sample',
  output: '4\n7\n6\n',
  time: '15 ms',
};

const tabs = (panel: TestsPanel): HTMLElement[] => [...panel.root.querySelectorAll<HTMLElement>('[role="tab"]')];
const selected = (panel: TestsPanel): string | undefined =>
  tabs(panel).find((tab) => tab.getAttribute('aria-selected') === 'true')?.textContent;
const captions = (panel: TestsPanel): string[] =>
  [...panel.root.querySelectorAll('.oc-test-field__head')].map((head) => head.firstChild?.textContent ?? '');

function mount(): TestsPanel {
  const panel = testsPanel('4A');
  document.body.replaceChildren(panel.root);
  panel.setTests(TESTS);
  return panel;
}

describe('the tests panel', () => {
  it('has one tab per test, the kept ones by their number, and shows one test', () => {
    const panel = mount();
    expect(tabs(panel).map((tab) => tab.textContent)).toEqual(['Sample 1', 'Sample 2', 'Kept 12']);
    expect(tabs(panel)[2]?.title).toBe('Kept test 12 from #310227741');
    expect(tabs(panel).map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
    expect(captions(panel)).toEqual(['Input', 'Expected']);
    expect(panel.root.querySelectorAll('[role="tabpanel"]')).toHaveLength(1);
  });

  it('moves with the arrow keys, Home and End', () => {
    const panel = mount();
    const press = (key: string): void => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    tabs(panel)[0]?.focus();
    press('ArrowRight');
    expect(selected(panel)).toBe('Sample 2');
    expect(document.activeElement?.textContent).toBe('Sample 2');
    press('End');
    expect(selected(panel)).toBe('Kept 12');
    press('ArrowRight');
    expect(selected(panel)).toBe('Sample 1');
  });

  it('marks each test after a run, opens the first that failed and fills the line that differs', () => {
    const panel = mount();
    panel.showRun({ phase: 'running', tests: TESTS, outcomes: [null, null, null] });
    expect(panel.root.querySelectorAll('.oc-spinner')).toHaveLength(3);
    panel.showRun({ phase: 'finished', tests: TESTS, outcomes: [passed, failed, passed] });
    expect(panel.root.querySelectorAll('.oc-tests__mark--ok')).toHaveLength(2);
    expect(panel.root.querySelectorAll('.oc-tests__mark--bad')).toHaveLength(1);
    expect(selected(panel)).toBe('Sample 2');
    expect(captions(panel)).toEqual(['Input', 'Expected', 'Your output']);
    expect([...panel.root.querySelectorAll('.oc-test-line--bad')].map((line) => line.textContent)).toEqual(['7']);
  });

  it('stays on the test the person chose during the run', () => {
    const panel = mount();
    panel.showRun({ phase: 'running', tests: TESTS, outcomes: [null, null, null] });
    tabs(panel)[2]?.click();
    panel.showRun({ phase: 'running', tests: TESTS, outcomes: [passed, failed, null] });
    panel.showRun({ phase: 'finished', tests: TESTS, outcomes: [passed, failed, passed] });
    expect(selected(panel)).toBe('Kept 12');
    panel.showRun({ phase: 'running', tests: TESTS, outcomes: [null, null, null] });
    panel.showRun({ phase: 'finished', tests: TESTS, outcomes: [passed, failed, passed] });
    expect(selected(panel)).toBe('Sample 2');
  });

  it('marks the first missing line in Expected when the output stops early', () => {
    const panel = mount();
    panel.showRun({ phase: 'finished', tests: TESTS, outcomes: [passed, { ...failed, output: '4\n5\n' }, passed] });
    const line = panel.root.querySelector('.oc-test-line--bad');
    expect(line?.textContent).toBe('6');
    expect(line?.closest('.oc-test-field')?.textContent).toContain('Expected');
  });

  it('offers Cancel only while a run by hand goes on', () => {
    const panel = mount();
    const cancel = vi.fn();
    const button = [...panel.root.querySelectorAll('button')].find(({ textContent }) => textContent === 'Cancel');
    expect(button?.hidden).toBe(true);
    panel.showRun({ phase: 'running', tests: TESTS, outcomes: [null, null, null], cancel });
    expect(button?.hidden).toBe(false);
    button?.click();
    expect(cancel).toHaveBeenCalledOnce();
    panel.showRun({ phase: 'stopped', tests: TESTS, outcomes: [null, null, null] });
    expect(button?.hidden).toBe(true);
    expect(panel.root.querySelectorAll('.oc-spinner')).toHaveLength(0);
  });

  it('dims the marks after an edit, and keeps them when a kept test goes away', () => {
    const panel = mount();
    panel.markStale();
    expect(panel.root.hasAttribute('data-oc-stale')).toBe(false);
    panel.showRun({ phase: 'finished', tests: TESTS, outcomes: [passed, failed, passed] });
    panel.markStale();
    expect(panel.root.hasAttribute('data-oc-stale')).toBe(true);
    panel.setTests(TESTS.slice(0, 2));
    expect(selected(panel)).toBe('Sample 2');
    expect(panel.root.querySelectorAll('.oc-tests__mark')).toHaveLength(2);
  });
});

describe('the words and the line of a run', () => {
  it('counts what failed', () => {
    expect(runSummary([passed, failed, passed])).toBe('1 of 3 tests failed');
    expect(runSummary([failed])).toBe('1 of 1 test failed');
    expect(runSummary([passed, { ...failed, canBeRight: true }])).toBe('1 of 2 can be right');
    expect(runSummary([passed, passed])).toBe('All 2 tests passed');
    expect(runSummary([passed])).toBe('The test passed');
  });

  it('finds the first different line', () => {
    expect(firstDifferentLine('1\n2\n3', '1\n2\n3')).toBeNull();
    expect(firstDifferentLine('1\n2\n3', '1\n0\n3')).toBe(1);
    expect(firstDifferentLine('1\n2\n3', '1\n2')).toBe(2);
    expect(firstDifferentLine('1', '1\n2')).toBe(1);
  });
});
