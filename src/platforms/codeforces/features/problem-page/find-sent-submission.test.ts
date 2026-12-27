import { OutsideTextError } from '@/core/features/error-log';
import type { Submission } from '@/platforms/codeforces/api/types';

import { canBeSameCompiler, findSentSubmission, type LostSubmit } from './find-sent-submission';

const { callApi } = vi.hoisted(() => ({ callApi: vi.fn() }));
vi.mock('@/platforms/codeforces/api/client', () => ({ callApi }));

const PRESSED_AT = Date.UTC(2026, 11, 24, 12, 0, 0);
const lost: LostSubmit = {
  contestId: 2294,
  index: 'B',
  handle: 'tester',
  language: 'GNU G++23 14.2 (64 bit, msys2)',
  notBefore: PRESSED_AT,
  knownIds: new Set(['70']),
};

const submission = (id: number, change: Partial<Submission> = {}): Submission => ({
  id,
  creationTimeSeconds: PRESSED_AT / 1000 + 2,
  problem: { contestId: 2294, index: 'B', name: 'Koshary II', type: 'PROGRAMMING', tags: [] },
  author: { members: [{ handle: 'tester' }], participantType: 'PRACTICE', ghost: false },
  programmingLanguage: 'C++23 (GCC 14-64, msys2)',
  passedTestCount: 0,
  timeConsumedMillis: 0,
  memoryConsumedBytes: 0,
  ...change,
});

async function search(): Promise<unknown> {
  const result = findSentSubmission(lost);
  await vi.advanceTimersByTimeAsync(60_000);
  return result;
}

beforeEach(() => {
  vi.useFakeTimers();
  callApi.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('findSentSubmission', () => {
  it('finds a submission that shows up late', async () => {
    callApi.mockResolvedValueOnce([]).mockResolvedValue([submission(77)]);
    expect(await search()).toEqual({ kind: 'found', id: '77' });
    expect(callApi).toHaveBeenCalledTimes(2);
  });

  it('passes over other problems, languages, older and known submissions', async () => {
    const other = submission(71).problem;
    callApi.mockResolvedValue([
      submission(76, { problem: { ...other, index: 'A' } }),
      submission(75, { programmingLanguage: 'PyPy 3-64' }),
      submission(74, { creationTimeSeconds: PRESSED_AT / 1000 - 30 }),
      submission(70),
    ]);
    expect(await search()).toEqual({ kind: 'absent' });
    expect(callApi.mock.calls.length).toBeLessThanOrEqual(5);
  });

  it('does not choose between two that fit', async () => {
    callApi.mockResolvedValue([submission(78), submission(77)]);
    expect(await search()).toEqual({ kind: 'several' });
  });

  it('never calls a list it could not read empty', async () => {
    callApi.mockResolvedValueOnce([]).mockRejectedValue(new Error('busy'));
    expect(await search()).toEqual({ kind: 'unreachable' });
    callApi.mockReset().mockReturnValue(new Promise(() => undefined));
    expect(await search()).toEqual({ kind: 'unreachable' });
    callApi.mockReset().mockRejectedValue(new OutsideTextError('contestId: no such contest'));
    expect(await search()).toEqual({ kind: 'unreachable' });
    expect(callApi).toHaveBeenCalledOnce();
  });
});

describe('canBeSameCompiler', () => {
  it.each([
    ['GNU G++17 7.3.0', 'C++17 (GCC 7-32)', true],
    ['GNU G++17 7.3.0', 'C++20 (GCC 13-64)', false],
    ['PyPy 3.10 (7.3.15, 64bit)', 'PyPy 3-64', true],
    ['Python 3.13.2', 'PyPy 3-64', false],
    ['Java 21 64bit', 'Java 8', false],
    ['Rust 1.89.0 (2024)', 'Rust 2024', true],
    ['Free Pascal 3.2.2', 'FPC', true],
    ['D DMD32 v2.105.0', 'D', true],
    ['JavaScript V8 4.8.0', 'JavaScript', true],
  ])('%s and %s: %s', (chosen, judged, expected) => {
    expect(canBeSameCompiler(chosen, judged)).toBe(expected);
  });
});
