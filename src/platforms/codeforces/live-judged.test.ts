import type { Submission } from './api/types';
import { applyJudged } from './live-judged';
import type { LiveState } from './live-submissions';

function judged(overrides: Partial<Submission>): Submission {
  return {
    id: 403112058,
    creationTimeSeconds: 0,
    problem: { contestId: 1555, index: 'D', name: 'Say No to Palindromes' },
    author: { members: [], participantType: 'PRACTICE' },
    programmingLanguage: 'C++',
    passedTestCount: 0,
    timeConsumedMillis: 0,
    memoryConsumedBytes: 0,
    ...overrides,
  } as Submission;
}

describe('applyJudged', () => {
  it('writes progress, then the verdict with memory floored as the status table writes it', () => {
    const state: LiveState = {
      subs: { '403112058': { id: '403112058', key: '', t: 0, verdict: '', passed: 0 } },
      owner: null,
    };
    expect(applyJudged(state, [judged({ verdict: 'TESTING', passedTestCount: 4 })], 5)).toEqual([]);
    expect(state.subs['403112058']).toMatchObject({ verdict: 'TESTING', passed: 4, key: '1555D' });
    const failed = applyJudged(
      state,
      [judged({ verdict: 'WRONG_ANSWER', passedTestCount: 4, memoryConsumedBytes: 2047, testset: 'TESTS' })],
      9,
    );
    expect(state.subs['403112058']).toMatchObject({ verdict: 'WRONG_ANSWER', kb: 1, testset: 'TESTS', doneAt: 9 });
    expect(failed).toHaveLength(1);
  });
});
