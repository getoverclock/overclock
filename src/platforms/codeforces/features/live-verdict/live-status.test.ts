import type { LiveSubmission } from '@/platforms/codeforces/live-submissions';

import { liveFactsText, liveStatusText, newVerdictSound } from './live-status';

const NOW = 1_700_000_000_000;

function submission(fields: Partial<LiveSubmission> = {}): LiveSubmission {
  return { id: 250_000_001, key: '1932C', cid: 1932, t: NOW, verdict: '', passed: 0, ...fields };
}

describe('liveStatusText', () => {
  it('shows the queue and the running test while judging', () => {
    expect(liveStatusText(submission())).toBe('In queue');
    expect(liveStatusText(submission({ verdict: 'TESTING', passed: 3 }))).toBe('Running on test 4');
  });

  it('shows the verdict once judged', () => {
    expect(liveStatusText(submission({ verdict: 'OK', doneAt: NOW }))).toBe('Accepted');
    expect(liveStatusText(submission({ verdict: 'WRONG_ANSWER', passed: 1, doneAt: NOW }))).toBe(
      'Wrong answer on test 2',
    );
    expect(liveStatusText(submission({ verdict: 'COMPILATION_ERROR', doneAt: NOW }))).toBe('Compilation error');
  });
});

describe('newVerdictSound', () => {
  const pending = submission();

  it('plays once, when the verdict arrives', () => {
    expect(newVerdictSound(pending, submission({ verdict: 'OK', doneAt: NOW }), false)).toBe('verdict-accepted');
    expect(newVerdictSound(pending, submission({ verdict: 'WRONG_ANSWER', doneAt: NOW }), false)).toBe(
      'verdict-rejected',
    );
    const judged = submission({ verdict: 'OK', doneAt: NOW });
    expect(newVerdictSound(judged, judged, false)).toBeNull();
    expect(newVerdictSound(undefined, judged, false)).toBeNull();
  });

  it('leaves the submission that the submit box shows to the box', () => {
    const accepted = submission({ verdict: 'OK', doneAt: NOW, inline: '/contest/1932/problem/C' });
    expect(newVerdictSound(pending, accepted, true)).toBeNull();
    expect(newVerdictSound(pending, accepted, false)).toBe('verdict-accepted');
  });
});

describe('liveFactsText', () => {
  it('shows time and memory after a run', () => {
    expect(liveFactsText(submission({ name: 'Koshary', verdict: 'OK', doneAt: NOW, ms: 46, kb: 2048 }))).toBe(
      '1932C Koshary · 46 ms · 2 MB',
    );
  });

  it('shows the passed tests while testing', () => {
    expect(liveFactsText(submission({ verdict: 'TESTING', passed: 3, ms: 15 }))).toBe('1932C · 3 passed');
  });

  it('shows no time or memory for a verdict given without a run', () => {
    expect(liveFactsText(submission({ verdict: 'COMPILATION_ERROR', doneAt: NOW, ms: 0, kb: 0 }))).toBe('1932C');
    expect(liveFactsText(submission({ verdict: 'SKIPPED', doneAt: NOW, ms: 30, kb: 1024 }))).toBe('1932C');
    expect(liveFactsText(submission({ verdict: 'WRONG_ANSWER', doneAt: NOW, ms: 0, kb: 0 }))).toBe('1932C');
  });
});
