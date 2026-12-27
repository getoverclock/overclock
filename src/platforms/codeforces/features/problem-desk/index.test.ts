import { fakeBrowser } from 'wxt/testing/fake-browser';

import { startProblemLayoutController, switchProblemLayout } from '@/platforms/codeforces/problem-layout';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';

import { ratioAt, sizeAfterKey, splitLine } from './divider';
import { problemDesk } from './index';
import { deskSamples } from './work-side';

const PROBLEM_URL = new URL('https://codeforces.com/problemset/problem/4/A');
const root = document.documentElement;

function drawProblemPage(): HTMLElement {
  document.body.innerHTML = `<div id="sidebar"></div><div id="pageContent"><div class="problemindexholder">
    <div class="ttypography"><div class="problem-statement"><div class="header"><div class="title">A. Test</div></div>
    <p>Text</p><div class="sample-tests"><div class="sample-test"><div class="input"><pre>8</pre></div>
    <div class="output"><pre>YES</pre></div></div></div></div></div></div></div>`;
  const statement = document.querySelector<HTMLElement>('.ttypography');
  if (!statement) throw new Error('no statement');
  return statement;
}

describe('the right side of a split', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    root.dataset.ocDs = 'overclock';
    vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
      addEventListener: () => undefined,
    } as unknown as MediaQueryList);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete root.dataset.ocDs;
    delete root.dataset.ocProblemLayout;
    root.style.removeProperty('--oc-over-split');
  });

  it('shows the kept tests after the samples and changes nothing in the statement in any layout', async () => {
    const kept = { input: '3\n', answer: 'NO\n', from: 1, test: 5, at: 1 };
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.keptTests('4A')]: [kept] });
    const statement = drawProblemPage();
    const before = statement.outerHTML;
    startProblemLayoutController(PROBLEM_URL.pathname);
    await problemDesk.start(PROBLEM_URL);
    await vi.waitFor(() => {
      expect(document.querySelectorAll('.oc-tests [role="tab"]')).toHaveLength(2);
    });
    expect(document.querySelector('.oc-side-label > [role="heading"]')?.textContent).toBe('Samples2');
    // The Tab key follows this order: the samples, their line, then the code box and what belongs to Bench.
    expect(document.querySelector('.oc-side-samples')?.nextElementSibling?.className).toContain(
      'oc-split-line--samples',
    );
    for (const layout of ['desk', 'bench', 'column', 'bench', 'desk', 'column'] as const) {
      switchProblemLayout(layout);
      expect(statement.outerHTML).toBe(before);
      expect(statement.closest('#pageContent > .problemindexholder')).not.toBeNull();
    }
  });

  it('keeps several messages of Codeforces apart, in one row over the split', async () => {
    const statement = drawProblemPage();
    statement.closest('.problemindexholder')?.insertAdjacentHTML('beforebegin', '<div>One</div><div>Two</div>');
    startProblemLayoutController(PROBLEM_URL.pathname);
    await problemDesk.start(PROBLEM_URL);
    const messages = [
      ...document.querySelectorAll('#pageContent > div:not(.oc-work-side, .oc-split-line, .problemindexholder)'),
    ];
    expect(messages.map((message) => message.textContent)).toEqual(['OneTwo']);
  });

  it('puts the submit box between the samples and the tests, also when it comes later', async () => {
    drawProblemPage();
    startProblemLayoutController(PROBLEM_URL.pathname);
    await problemDesk.start(PROBLEM_URL);
    const submit = document.createElement('div');
    submit.className = 'oc-submit';
    document.querySelector('.problemindexholder')?.after(submit);
    await vi.waitFor(() => {
      expect(submit.parentElement?.className).toBe('oc-work-side');
    });
    expect(submit.previousElementSibling?.className).toContain('oc-split-line--samples');
    expect(submit.nextElementSibling?.className).toContain('oc-split-line--tests');
    expect(document.querySelectorAll('.oc-work-side')).toHaveLength(1);
  });

  it('tells the style sheet in a split how much stands over the statement, and says nothing in Column', async () => {
    const statement = drawProblemPage();
    const holder = statement.closest('.problemindexholder');
    if (!holder) throw new Error('no holder');
    vi.spyOn(holder, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 130 - 40, 600, 2000));
    vi.stubGlobal('scrollY', 40);
    startProblemLayoutController(PROBLEM_URL.pathname);
    await problemDesk.start(PROBLEM_URL);
    expect(root.style.getPropertyValue('--oc-over-split')).toBe('');
    switchProblemLayout('desk');
    expect(root.style.getPropertyValue('--oc-over-split')).toBe('130px');
    vi.unstubAllGlobals();
  });

  it('keeps the wheel over the right side of a split from moving the page, and leaves it alone in Column', async () => {
    drawProblemPage();
    startProblemLayoutController(PROBLEM_URL.pathname);
    await problemDesk.start(PROBLEM_URL);
    const isHeld = (): boolean => {
      const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
      document.querySelector('.oc-side-label')?.dispatchEvent(wheel);
      return wheel.defaultPrevented;
    };
    expect(isHeld()).toBe(false);
    switchProblemLayout('desk');
    expect(isHeld()).toBe(true);
  });

  it('gives a page without a statement back to Column', async () => {
    localStorage.setItem('oc-problem-layout', 'desk');
    startProblemLayoutController(PROBLEM_URL.pathname);
    expect(root.dataset.ocProblemLayout).toBe('desk');
    document.body.innerHTML = '<div id="pageContent"><a href="/statement.pdf">PDF</a></div>';
    await problemDesk.start(PROBLEM_URL);
    expect(root.hasAttribute('data-oc-problem-layout')).toBe(false);
    expect(document.querySelector('.oc-split-line')).toBeNull();
  });
});

describe('the samples of Desk', () => {
  it('folds a sample over 12 lines and opens it whole', () => {
    const input = Array.from({ length: 56 }, (_, i) => String(i)).join('\n') + '\n';
    const samples = deskSamples('4A');
    samples.setTests([{ input, output: '1\n' }]);
    const text = (): string => samples.list.querySelector('.oc-test-field__text')?.textContent ?? '';
    expect(text().split('\n')).toHaveLength(12);
    const more = samples.list.querySelector<HTMLElement>('.oc-side-sample__all');
    expect(more?.textContent).toBe('Show all 56 lines');
    more?.click();
    expect(text().split('\n')).toHaveLength(56);
    expect(samples.list.querySelector('.oc-side-sample__all')).toBeNull();
  });

  it('lights the lines of one test in the input and the output', () => {
    const samples = deskSamples('4A');
    samples.setTests([
      { input: '2\n7\n8\n', output: 'a\nb\n', lineTests: { input: [null, '1', '2'], output: ['1', '2'] } },
    ]);
    const lines = [...samples.list.querySelectorAll('.oc-test-line')];
    lines[2]?.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(lines.filter((line) => line.hasAttribute('data-oc-on')).map((line) => line.textContent)).toEqual(['8', 'b']);
    samples.list.dispatchEvent(new Event('pointerleave'));
    expect(samples.list.querySelector('[data-oc-on]')).toBeNull();
  });

  it('draws short samples slim, and a sample with a long line with a head', () => {
    const samples = deskSamples('4A');
    samples.setTests([
      { input: '47\n', output: 'YES\n' },
      { input: '1000000000 1000000000\n', output: '1\n' },
    ]);
    const isSlim = [...samples.list.children].map((card) => card.hasAttribute('data-oc-slim'));
    expect(isSlim).toEqual([true, false]);
    expect(samples.list.querySelectorAll('[aria-label^="Copy"]')).toHaveLength(4);
  });

  it('marks each sample after a run and shows the output of the failed one beside the expected', () => {
    const tests = [
      { input: '47\n', output: 'YES\n' },
      { input: '16\n', output: 'YES\n' },
    ];
    const outcome = { crashed: false, time: '15 ms' };
    const samples = deskSamples('4A');
    samples.setTests(tests);
    samples.showRun({ phase: 'running', tests, outcomes: [null, null], cancel: () => undefined });
    const cancel = samples.label.querySelector('button');
    expect(cancel?.hidden).toBe(false);
    const outcomes = [
      { ...outcome, passed: true, verdict: 'Passed', output: 'YES\n' },
      { ...outcome, passed: false, verdict: 'Different from the sample', output: 'NO\n' },
    ];
    samples.showRun({ phase: 'finished', tests, outcomes });
    expect(cancel?.hidden).toBe(true);
    const [first, second] = samples.list.children;
    expect(first?.querySelector('.oc-tests__mark--ok')).not.toBeNull();
    expect(first?.querySelectorAll('.oc-test-field')).toHaveLength(2);
    expect(second?.querySelector('.oc-tests__mark--bad')).not.toBeNull();
    const captions = [...(second?.querySelectorAll('.oc-test-field__caption') ?? [])];
    expect(captions.map((caption) => caption.textContent)).toEqual(['Input', 'Expected', 'Your output']);
    expect(second?.querySelector('.oc-test-line--bad')?.textContent).toBe('NO');
    samples.markStale();
    expect(samples.list.hasAttribute('data-oc-stale')).toBe(true);
    samples.setTests(tests);
    expect(samples.list.querySelectorAll('.oc-tests__mark')).toHaveLength(2);
  });

  it('scrolls to the first failed sample, but not when the person scrolled during the run', () => {
    const boxes = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const isFailed = this.hasAttribute('data-oc-failed');
      return new DOMRect(0, isFailed ? 300 : 0, 100, isFailed ? 50 : 100);
    });
    const tests = ['1\n', '2\n'].map((input) => ({ input, output: 'YES\n' }));
    const failed = { crashed: false, passed: false, time: '', verdict: 'Different from the sample', output: 'NO\n' };
    const scrollAfterRun = (scrolledInRun: number): number => {
      const samples = deskSamples('4A');
      samples.setTests(tests);
      samples.showRun({ phase: 'running', tests, outcomes: [null, null] });
      if (scrolledInRun) samples.list.scrollTop = scrolledInRun;
      samples.showRun({ phase: 'finished', tests, outcomes: [null, failed] });
      return samples.list.scrollTop;
    };
    expect(scrollAfterRun(0)).toBe(250);
    expect(scrollAfterRun(40)).toBe(40);
    boxes.mockRestore();
  });

  it('says that a problem has none', () => {
    const samples = deskSamples('4A');
    samples.setTests([]);
    expect(samples.label.querySelector('[role="heading"]')?.textContent).toBe('No samples');
  });
});

describe('a line between two parts', () => {
  const sides = { size: 672, total: 1344, min: 480, max: 864 };

  it('lands on the default near it, and stays inside the limits', () => {
    expect(ratioAt('problemDeskRatio', 672 + 12, sides)).toBeNull();
    expect(ratioAt('problemDeskRatio', 672 + 13, sides)).toBeCloseTo(685 / 1344);
    expect(ratioAt('problemDeskRatio', 100, sides)).toBeCloseTo(480 / 1344);
    expect(ratioAt('problemDeskRatio', 5000, sides)).toBeCloseTo(864 / 1344);
  });

  it('takes the size of short samples as the default place, and holds the samples to their limits', () => {
    const long = { size: 476, total: 760, min: 96, max: 476, rest: 476 };
    expect(ratioAt('problemSamplesRatio', 304, long)).toBeCloseTo(304 / 760);
    expect(ratioAt('problemSamplesRatio', 10, long)).toBeCloseTo(96 / 760);
    expect(ratioAt('problemSamplesRatio', 470, long)).toBeNull();
    const short = { size: 200, total: 760, min: 96, max: 200, rest: 200 };
    expect(ratioAt('problemSamplesRatio', 200, short)).toBeNull();
    expect(ratioAt('problemSamplesRatio', 150, short)).toBeCloseTo(150 / 760);
  });

  it('grows the samples with a drag or a key down, and a pull against a limit saves nothing', () => {
    let size = 200;
    const line = splitLine({
      setting: 'problemSamplesRatio',
      kind: 'samples',
      label: 'Resize the samples',
      follows: [],
      measure: () => ({ size, total: 1000, min: 96, max: 600 }),
    });
    line.setPointerCapture = () => undefined;
    const drag = (from: number, to: number): void => {
      line.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientY: from }));
      line.dispatchEvent(new PointerEvent('pointermove', { clientY: to }));
      line.dispatchEvent(new PointerEvent('pointerup'));
    };
    const saved = (): string | null => localStorage.getItem('oc-samples-ratio');
    drag(300, 350);
    expect(saved()).toBe('0.25');
    line.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(saved()).toBe('0.216');
    line.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true }));
    expect(saved()).toBe('0.136');
    size = 600;
    drag(300, 400);
    line.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(saved()).toBe('0.136');
    line.dispatchEvent(new MouseEvent('dblclick'));
    expect(saved()).toBeNull();
  });

  it('moves 16 px with an arrow, 64 px with Shift, and to the limits with Home and End', () => {
    const arrows = ['ArrowLeft', 'ArrowRight'] as const;
    expect(sizeAfterKey('ArrowLeft', false, sides, arrows)).toBe(656);
    expect(sizeAfterKey('ArrowRight', true, sides, arrows)).toBe(736);
    expect(sizeAfterKey('Home', false, sides, arrows)).toBe(480);
    expect(sizeAfterKey('End', false, sides, arrows)).toBe(864);
    expect(sizeAfterKey('ArrowUp', false, sides, arrows)).toBeNull();
  });
});
