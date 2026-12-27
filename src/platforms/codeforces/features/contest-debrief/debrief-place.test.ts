import { debriefHintKey } from '@/platforms/codeforces/skin/adapters/contest-problem-columns';

import { expectedDebrief, forgetDebrief, rememberDebrief } from './debrief-place';

const SHAPE = { rows: 6, lines: [1, 2], results: [['Solved at 0:11', '+1', '']] } as const;

describe('will the debrief come', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
  });

  it('expects the debrief this user saw here before, in the shape it had', () => {
    rememberDebrief(1, 'Tourist', SHAPE);
    expect(expectedDebrief(1, 'tourist')).toEqual(SHAPE);
  });

  it('leaves broken words of the results out and keeps the rest', () => {
    const stored = { handle: 'tourist', rows: 6, lines: [1], results: [['Solved at 0:11', 1]] };
    localStorage.setItem(debriefHintKey(1), JSON.stringify(stored));
    expect(expectedDebrief(1, 'tourist')).toEqual({ rows: 6, lines: [1] });
  });

  it('does not know on a first visit, also when the table marks solved and tried problems', () => {
    document.body.innerHTML = '<table class="problems"><tr class="accepted-problem"><td class="id">A</td></tr></table>';
    expect(expectedDebrief(1, 'tourist')).toBeNull();
  });

  it('expects nothing when signed out, for another user or for another contest', () => {
    rememberDebrief(1, 'tourist', SHAPE);
    expect(expectedDebrief(1, '')).toBeNull();
    expect(expectedDebrief(1, 'Benq')).toBeNull();
    expect(expectedDebrief(2, 'tourist')).toBeNull();
  });

  it('expects nothing while a new run of the contest counts down', () => {
    rememberDebrief(1, 'tourist', SHAPE);
    document.body.innerHTML = '<span class="countdown before-contest-1-finish">00:14:00</span>';
    expect(expectedDebrief(1, 'tourist')).toBeNull();
  });

  it('expects nothing once the debrief is forgotten', () => {
    rememberDebrief(1, 'tourist', SHAPE);
    forgetDebrief(1);
    expect(expectedDebrief(1, 'tourist')).toBeNull();
  });

  it.each([
    '1',
    'null',
    '{',
    '{"handle":"tourist"}',
    '{"handle":"tourist","rows":6,"lines":[]}',
    '{"handle":"tourist","rows":9999,"lines":[1]}',
    '{"handle":"tourist","rows":6,"lines":[1,"x"]}',
  ])('guesses no height from the stored value %s', (stored) => {
    localStorage.setItem(debriefHintKey(1), stored);
    expect(expectedDebrief(1, 'tourist')).toBeNull();
  });
});
