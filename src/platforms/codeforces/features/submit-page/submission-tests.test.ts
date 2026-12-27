import { fakeBrowser } from 'wxt/testing/fake-browser';

import { submissionTestsSwitch, testNumbers } from './submission-tests';

const TWO = {
  testCount: '2',
  'accepted#1': 'true',
  'verdict#1': 'OK',
  'timeConsumed#1': '15',
  'memoryConsumed#1': '0',
  'input#1': '5\r\n',
  'answer#1': '1\r\n',
  'output#1': '1\r\n',
  'checkerStdoutAndStderr#1': 'ok',
  'accepted#2': 'false',
  'rejected#2': 'true',
  'verdict#2': 'WRONG_ANSWER',
  'input#2': '7\n8...',
  'answer#2': 'YES\nNO',
  'output#2': 'YES\nYES',
  'checkerStdoutAndStderr#2': '',
};

function mount(answers: (object | null)[], isOwn = true): { button: HTMLButtonElement; fetches: () => number } {
  const fetchMock = vi.fn(() => {
    const answer = answers.shift();
    return Promise.resolve(answer ? Response.json(answer) : new Response('Busy', { status: 503 }));
  });
  vi.stubGlobal('fetch', fetchMock);
  document.body.innerHTML = '<div class="tests-placeholder"></div>';
  const button = submissionTestsSwitch('77', document.querySelector('.tests-placeholder') ?? document.body, isOwn);
  document.body.prepend(button);
  return { button, fetches: () => fetchMock.mock.calls.length };
}

const panels = (): HTMLDetailsElement[] => [...document.querySelectorAll<HTMLDetailsElement>('.oc-submission-test')];
const blocks = (panel: Element | undefined): string[] =>
  [...(panel?.querySelectorAll('.oc-test-code') ?? [])].map((block) => block.getAttribute('aria-label') ?? '');
const section = (): HTMLElement | null => document.querySelector('.oc-submission-tests');

describe('the tests of a submission', () => {
  let shown: Element[] = [];
  beforeEach(() => {
    fakeBrowser.reset();
    shown = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      shown.push(this);
    };
    window.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the numbers of the tests in their order', () => {
    expect(testNumbers({ 'accepted#10': 'true', 'accepted#2': 'true', 'input#2': '', testCount: '2' })).toEqual([
      2, 10,
    ]);
  });

  it('opens on the failed test, closes, and asks Codeforces once', async () => {
    const { button, fetches } = mount([TWO]);
    button.click();
    await vi.waitFor(() => {
      expect(panels()).toHaveLength(2);
    });
    expect(shown.at(-1)).toBe(panels()[1]);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.textContent).toBe('Hide tests');
    button.click();
    expect(section()?.hidden).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.textContent).toBe('Show tests');
    button.click();
    expect(section()?.hidden).toBe(false);
    expect(fetches()).toBe(1);
  });

  it('draws the blocks of the failed test sheet and leaves out the empty ones', async () => {
    const { button } = mount([TWO], false);
    button.click();
    await vi.waitFor(() => {
      expect(panels()).toHaveLength(2);
    });
    expect(blocks(panels()[0])).toEqual(['Input', 'Expected', 'Output', 'Checker comment']);
    expect(blocks(panels()[1])).toEqual(['Input', 'Expected', 'Output']);
    const words = panels()[1]?.textContent ?? '';
    expect(words).toContain('Wrong answer');
    expect(words).toContain('First different line: 2.');
    expect(words).toContain('The rest is cut');
    expect(panels()[0]?.textContent).not.toContain('First different line');
  });

  it('folds the passed tests of a long list', async () => {
    const many = Object.fromEntries(
      Array.from({ length: 11 }, (_, at) => [
        [`accepted#${String(at + 1)}`, String(at !== 5)],
        [`verdict#${String(at + 1)}`, at === 5 ? 'TIME_LIMIT_EXCEEDED' : 'OK'],
        [`input#${String(at + 1)}`, '1'],
      ]).flat(),
    ) as object;
    const { button } = mount([many]);
    button.click();
    await vi.waitFor(() => {
      expect(panels()).toHaveLength(11);
    });
    expect(panels().flatMap((panel, at) => (panel.open ? [at + 1] : []))).toEqual([6]);
    expect(blocks(panels()[0])).toEqual([]);
  });

  it('says when Codeforces does not answer, and tries again', async () => {
    const { button, fetches } = mount([null, TWO]);
    button.click();
    await vi.waitFor(() => {
      expect(section()?.textContent).toContain('Codeforces did not answer');
    });
    [...document.querySelectorAll('button')].find((one) => one.textContent === 'Try again')?.click();
    await vi.waitFor(() => {
      expect(panels()).toHaveLength(2);
    });
    expect(fetches()).toBe(2);
  });

  it('says when Codeforces shows no tests', async () => {
    const { button } = mount([{ source: 'int main() {}' }]);
    button.click();
    await vi.waitFor(() => {
      expect(section()?.textContent).toContain('Codeforces shows no tests of this submission.');
    });
  });
});
