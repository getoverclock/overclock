import { isFinalAccept, judgedVerdictText, pendingVerdictText } from './verdicts';

describe('judgedVerdictText', () => {
  it('names the failing test for verdicts that stop on one', () => {
    expect(judgedVerdictText({ verdict: 'WRONG_ANSWER', passed: 2 })).toBe('Wrong answer on test 3');
    expect(judgedVerdictText({ verdict: 'IDLENESS_LIMIT_EXCEEDED', passed: 0 })).toBe(
      'Idleness limit exceeded on test 1',
    );
  });

  it('leaves other verdicts without a test number', () => {
    expect(judgedVerdictText({ verdict: 'OK', passed: 40, testset: 'TESTS' })).toBe('Accepted');
    expect(judgedVerdictText({ verdict: 'COMPILATION_ERROR', passed: 0 })).toBe('Compilation error');
  });
});

describe('a verdict on the pretests', () => {
  it('never says Accepted, and is not final', () => {
    const passed = { verdict: 'OK', passed: 12, testset: 'PRETESTS' };
    expect(judgedVerdictText(passed)).toBe('Pretests passed');
    expect(isFinalAccept(passed.verdict, passed.testset)).toBe(false);
    expect(isFinalAccept('OK', 'TESTS')).toBe(true);
    expect(judgedVerdictText({ verdict: 'WRONG_ANSWER', passed: 2, testset: 'PRETESTS' })).toBe(
      'Wrong answer on pretest 3',
    );
    expect(pendingVerdictText({ verdict: 'TESTING', passed: 3, testset: 'PRETESTS' })).toBe('Running on pretest 4');
  });
});

it('gives the points of a partial result', () => {
  expect(judgedVerdictText({ verdict: 'PARTIAL', passed: 4, points: 40 })).toBe('Partial result: 40 points');
});

describe('pendingVerdictText', () => {
  it('names the test Codeforces runs, else says the submission waits', () => {
    expect(pendingVerdictText({ verdict: 'TESTING', passed: 3 })).toBe('Running on test 4');
    expect(pendingVerdictText({ verdict: undefined, passed: 0 })).toBe('In queue');
  });
});
