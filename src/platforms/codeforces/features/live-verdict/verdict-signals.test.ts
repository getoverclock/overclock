import type { LiveState, LiveSubmission } from '@/platforms/codeforces/live-submissions';

import {
  BADGE_RESULT_MS,
  badgeFor,
  isSubmissionOfPage,
  judgingSignal,
  newlyJudged,
  shouldNotifyVerdict,
  titlePrefix,
  verdictNotificationTitle,
} from './verdict-signals';

const NOW = 1_700_000_000_000;

function submission(fields: Partial<LiveSubmission> = {}): LiveSubmission {
  return {
    id: 7,
    key: '2294A',
    name: 'Domino String',
    cid: 2294,
    t: NOW,
    verdict: '',
    passed: 0,
    handle: 'me',
    ...fields,
  };
}

function state(...subs: LiveSubmission[]): LiveState {
  return { subs: Object.fromEntries(subs.map((sub) => [String(sub.id), sub])), owner: null, account: 'me' };
}

describe('shouldNotifyVerdict', () => {
  it.each([
    ['no Codeforces tab', [], true],
    ['a hidden tab', [{ visible: false, focused: false }], true],
    ['a visible tab in a window without focus', [{ visible: true, focused: false }], true],
    ['a focused but hidden tab', [{ visible: false, focused: true }], true],
    ['a visible, focused tab', [{ visible: true, focused: true }], false],
    [
      'one looked-at tab among others',
      [
        { visible: true, focused: false },
        { visible: true, focused: true },
      ],
      false,
    ],
  ])('%s: notify %s', (_case, tabs, expected) => {
    expect(shouldNotifyVerdict(tabs)).toBe(expected);
  });
});

describe('newlyJudged', () => {
  it('returns only submissions that went from judging to a verdict', () => {
    const before = state(submission(), submission({ id: 8, verdict: 'OK', doneAt: NOW }));
    const after = state(
      submission({ verdict: 'WRONG_ANSWER', passed: 6, doneAt: NOW + 1 }),
      submission({ id: 8, verdict: 'OK', doneAt: NOW }),
      submission({ id: 9, verdict: 'OK', doneAt: NOW }),
    );
    expect(newlyJudged(before, after).map((sub) => sub.id)).toEqual([7]);
    expect(newlyJudged(after, undefined)).toEqual([]);
  });
});

describe('verdictNotificationTitle', () => {
  it('names the problem on an accept and the failing test on a rejection', () => {
    expect(verdictNotificationTitle(submission({ verdict: 'OK', doneAt: NOW }))).toBe('Accepted: 2294A Domino String');
    expect(verdictNotificationTitle(submission({ verdict: 'WRONG_ANSWER', passed: 6, doneAt: NOW }))).toBe(
      'Wrong answer on test 7: 2294A',
    );
  });
});

describe('badgeFor', () => {
  const result = (verdict: string) => ({ id: '7', verdict, doneAt: NOW });

  it('shows a neutral mark while judging', () => {
    expect(badgeFor(true, result('OK'), 0, NOW)).toEqual({ text: '…', color: '#6b7280' });
  });

  it.each([
    ['OK', 'AC', '#16a34a'],
    ['WRONG_ANSWER', 'WA', '#dc2626'],
    ['TIME_LIMIT_EXCEEDED', 'TLE', '#dc2626'],
    ['RUNTIME_ERROR', 'RE', '#dc2626'],
    ['COMPILATION_ERROR', 'CE', '#dc2626'],
    ['MEMORY_LIMIT_EXCEEDED', 'MLE', '#dc2626'],
    ['CHALLENGED', 'HACK', '#dc2626'],
    ['SKIPPED', 'SKIP', '#dc2626'],
  ])('%s shows %s', (verdict, text, color) => {
    expect(badgeFor(false, result(verdict), 0, NOW + 1000)).toEqual({ text, color });
  });

  it('does not say AC for the pretests', () => {
    expect(badgeFor(false, { ...result('OK'), testset: 'PRETESTS' }, 0, NOW + 1000)?.text).toBe('PRE');
  });

  it('clears once seen or after ten minutes', () => {
    expect(badgeFor(false, result('OK'), NOW + 5000, NOW + 6000)).toBeNull();
    expect(badgeFor(false, result('OK'), 0, NOW + BADGE_RESULT_MS)).toBeNull();
    expect(badgeFor(false, null, 0, NOW)).toBeNull();
  });
});

describe('tab title signal', () => {
  it('matches the problem page, the inline box page and the contest status page', () => {
    const sub = submission({ inline: '/problemset/problem/2294/A' });
    expect(isSubmissionOfPage(sub, '/contest/2294/problem/A')).toBe(true);
    expect(isSubmissionOfPage(sub, '/problemset/problem/2294/A')).toBe(true);
    expect(isSubmissionOfPage(sub, '/contest/2294/my')).toBe(true);
    expect(isSubmissionOfPage(sub, '/contest/2294/problem/B')).toBe(false);
    expect(isSubmissionOfPage(sub, '/contest/2295/my')).toBe(false);
  });

  it('says nothing about the submission of another account', () => {
    const theirs = state(submission({ handle: 'somebody' }));
    expect(judgingSignal(theirs, '/contest/2294/problem/A', 'me')).toBeNull();
    expect(judgingSignal(theirs, '/contest/2294/problem/A', 'Somebody')).toEqual({ kind: 'queue' });
  });

  it('shows the queue, the running test and the short verdict', () => {
    expect(judgingSignal(state(submission()), '/contest/2294/problem/A', 'me')).toEqual({ kind: 'queue' });
    const running = judgingSignal(
      state(submission({ verdict: 'TESTING', passed: 11 })),
      '/contest/2294/problem/A',
      'me',
    );
    expect(running && titlePrefix(running)).toBe('▶ Test 12');
    expect(
      judgingSignal(state(submission({ verdict: 'OK', doneAt: NOW })), '/contest/2294/problem/A', 'me'),
    ).toBeNull();
    expect(titlePrefix({ kind: 'result', id: '7', verdict: 'OK', passed: 30 })).toBe('✓ Accepted');
    expect(titlePrefix({ kind: 'result', id: '7', verdict: 'OK', passed: 30, testset: 'PRETESTS' })).toBe(
      '✓ Pretests passed',
    );
    expect(titlePrefix({ kind: 'result', id: '7', verdict: 'WRONG_ANSWER', passed: 6 })).toBe('✕ WA 7');
    expect(titlePrefix({ kind: 'result', id: '7', verdict: 'COMPILATION_ERROR', passed: 0 })).toBe('✕ CE');
  });
});
