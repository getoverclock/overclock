import { translatePage } from '@@/tools/test-setup/page-translator';

import {
  type AnswerRules,
  judgeSampleRun,
  onSampleRun,
  readAnswerRules,
  readPageSamples,
  reportSampleRun,
  sampleRunObstacle,
  type SampleRunReport,
  type SampleTest,
} from './sample-tests';

const sample: SampleTest = { input: '1\n', output: '2\n3\n' };

describe('the samples of the statement', () => {
  it('keeps the lines of an old sample whose lines end with <br>, also where the sample is not drawn', () => {
    document.body.innerHTML = `<div class="sample-tests" style="display: none"><div class="sample-test">
      <div class="input"><pre>3 4<br>5 6<br></pre></div><div class="output"><pre>YES<br>NO</pre></div></div></div>`;
    expect(readPageSamples()).toEqual([{ input: '3 4\n5 6\n', output: 'YES\nNO\n' }]);
  });

  it('knows the test of each line of a sample that numbers its tests', () => {
    document.body.innerHTML = `<div class="sample-test"><div class="input"><pre><div class="test-example-line test-example-line-0">2</div><div class="test-example-line test-example-line-1">7</div><div class="test-example-line test-example-line-2">8</div></pre></div>
      <div class="output"><pre>a
b</pre></div></div>`;
    expect(readPageSamples()).toEqual([
      { input: '2\n7\n8\n', output: 'a\nb\n', lineTests: { input: [null, '1', '2'], output: [] } },
    ]);
  });

  it('stays what Codeforces wrote after Chrome translated the page, with the rules of the statement', () => {
    document.body.innerHTML = `<div class="problem-statement"><p>The absolute or relative error is at most 10^-2.</p>
      <div class="sample-test"><div class="input"><pre>two words</pre></div><div class="output"><pre>1.0</pre></div></div></div>`;
    const samples = readPageSamples();
    translatePage(document.body);
    for (const text of document.querySelectorAll('p')) text.textContent = 'El error es como mucho 10^-2.';
    expect(readPageSamples()).toEqual(samples);
    expect(judgeSampleRun(samples[0] ?? sample, { verdict: 'OK', output: '1.001' }).passed).toBe(true);
  });
});

describe('the outcome of a run', () => {
  it('passes output that differs only in spaces at the end', () => {
    expect(judgeSampleRun(sample, { verdict: 'OK', output: '2 \r\n3\r\n\r\n', stat: '15 ms,  0 KB' })).toEqual({
      passed: true,
      crashed: false,
      verdict: 'Passed',
      output: '2 \n3\n\n',
      time: '15 ms, 0 KB',
    });
  });

  it('tells a different answer from a run that failed', () => {
    expect(judgeSampleRun(sample, { verdict: 'OK', output: '2\n4' })).toMatchObject({
      passed: false,
      crashed: false,
      verdict: 'Different from the sample',
    });
    expect(judgeSampleRun(sample, { verdict: 'RUNTIME_ERROR', output: '' })).toMatchObject({
      passed: false,
      crashed: true,
      verdict: 'Runtime error',
      output: 'RUNTIME_ERROR',
    });
  });
});

describe('the comparison of a run with the sample', () => {
  const outcome = (expected: string, output: string, rules: Partial<AnswerRules> = {}): string => {
    const all = { anyCase: false, tolerance: 0, severalAnswers: false, ...rules };
    const judged = judgeSampleRun({ input: '', output: expected }, { verdict: 'OK', output }, all);
    return judged.passed ? 'passed' : judged.canBeRight ? 'can be right' : 'different';
  };

  it.each([
    ['other spaces and line ends', '1 2\n3', '1  2 3\n', {}, 'passed'],
    ['another case that the statement allows', 'YES\nNO', 'Yes\nno', { anyCase: true }, 'passed'],
    ['another case that it does not name', 'YES', 'Yes', {}, 'can be right'],
    ['another order', '1 2 3', '3 1 2', {}, 'can be right'],
    ['one of several answers', '1 2', '5 7', { severalAnswers: true }, 'can be right'],
    ['an error inside the limit', '0.333333', '0.33333334', { tolerance: 1e-6 }, 'passed'],
    ['an error outside the limit', '0.333333', '0.3334', { tolerance: 1e-6 }, 'different'],
    ['an error without a limit', '0.333333', '0.33333334', {}, 'different'],
    ['no output', '1', '', { severalAnswers: true }, 'different'],
    ['another number', '4', '5', {}, 'different'],
  ])('%s', (_name, expected, output, rules, result) => {
    expect(outcome(expected, output, rules)).toBe(result);
  });

  it('reads the rules from the usual phrases', () => {
    const rules = (text: string): AnswerRules => readAnswerRules(text);
    expect(rules('You can output the answer in any case (upper or lower).').anyCase).toBe(true);
    expect(rules('if its absolute or relative error does not exceed $$$10^{-4}$$$').tolerance).toBeCloseTo(1e-4);
    expect(rules('relative or absolute error will not exceed 10 - 9').tolerance).toBeCloseTo(1e-9, 12);
    expect(rules('If there are multiple answers, print any of them.').severalAnswers).toBe(true);
    expect(rules('Print one integer, the number of ways.')).toEqual({
      anyCase: false,
      tolerance: 0,
      severalAnswers: false,
    });
  });
});

describe('the report of a run', () => {
  const report: SampleRunReport = { phase: 'finished', tests: [sample], outcomes: [null] };

  it('reaches every listener until it stops, and one that throws does not stop the run', () => {
    const heard: string[] = [];
    vi.spyOn(console, 'error').mockReturnValue();
    vi.spyOn(console, 'warn').mockReturnValue();
    const stopBroken = onSampleRun(() => {
      throw new Error('broken view');
    });
    const stop = onSampleRun(({ phase }) => heard.push(phase));
    expect(() => {
      reportSampleRun(report);
    }).not.toThrow();
    stop();
    reportSampleRun(report);
    stopBroken();
    expect(heard).toEqual(['finished']);
  });
});

describe('a problem whose samples cannot run', () => {
  const statement = (header: string, section = ''): void => {
    document.body.innerHTML = `<div class="problem-statement"><div class="header">${header}</div>
      <div><div class="section-title">${section}</div></div></div>`;
  };
  const file = (kind: string, name: string): string =>
    `<div class="${kind}-file"><div class="property-title">${kind}</div>${name}</div>`;

  it('names the files, and knows an interactive problem', () => {
    statement(file('input', 'input.txt') + file('output', 'output.txt'));
    expect(sampleRunObstacle()).toContain('(input.txt, output.txt)');
    statement('', 'Interaction');
    expect(sampleRunObstacle()).toContain('interactive');
  });

  it.each(['standard input', 'стандартный ввод'])('runs them on %s', (name) => {
    statement(file('input', name), 'Input');
    expect(sampleRunObstacle()).toBeNull();
  });
});
