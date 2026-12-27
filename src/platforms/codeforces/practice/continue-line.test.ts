import { continueLine } from './continue-line';
import type { PracticeChoices } from './practice-choices';
import type { ContestItem, PracticeLog } from './practice-log';
import { PRACTICE_FIXTURE_NOW, PRACTICE_LOG_FIXTURE } from './practice-log.fixture';

const NOW = PRACTICE_FIXTURE_NOW.getTime();
const TODAY = '2026-12-22';

const keyOf = (choices: PracticeChoices, log: PracticeLog = PRACTICE_LOG_FIXTURE): string | null => {
  const line = continueLine(log, choices, NOW);
  return line?.type === 'problem' ? line.item.key : null;
};

describe('continueLine', () => {
  it('names a running round before anything else, also when the stored phase is old', () => {
    const [today, ...earlier] = PRACTICE_LOG_FIXTURE.days;
    const run: ContestItem = { ...(today!.items[0] as ContestItem), startAt: NOW / 1000 - 60, phase: 'finished' };
    const log = { ...PRACTICE_LOG_FIXTURE, days: [{ ...today!, items: [run] }, ...earlier] };
    expect(continueLine(log, { '2157D': { at: 1, retryOn: TODAY } }, NOW)).toEqual({ type: 'running', run });
  });

  it('passes over a skipped problem until it is worked on again', () => {
    const first = keyOf({})!;
    const next = keyOf({ [first]: { at: NOW } });
    expect(next).not.toBeNull();
    expect(next).not.toBe(first);
    expect(keyOf({ [first]: { at: 1 } })).toBe(first);
  });

  it('names a planned problem on its day and 6 days more, and not before', () => {
    const planned = (retryOn: string): string | null => keyOf({ '2098F': { at: 1, retryOn } });
    expect(planned(TODAY)).toBe('2098F');
    expect(planned('2026-12-16')).toBe('2098F');
    expect(planned('2026-12-15')).not.toBe('2098F');
    expect(planned('2026-12-23')).not.toBe('2098F');
    expect(keyOf({ '2190D': { at: 1, retryOn: '2026-12-23' } })).not.toBe('2190D');
  });

  it('forgets a plan once the problem is solved or was worked on that day', () => {
    expect(keyOf({ '2161C': { at: 1, retryOn: TODAY } })).toBe(keyOf({}));
    const open = PRACTICE_LOG_FIXTURE.open.map((item) =>
      item.key === '2098F' ? { ...item, lastAt: NOW / 1000 - 60 } : item,
    );
    expect(keyOf({ '2098F': { at: 1, retryOn: TODAY } }, { ...PRACTICE_LOG_FIXTURE, open })).not.toBe('2098F');
  });

  it('is empty when everything left is skipped', () => {
    const log = { ...PRACTICE_LOG_FIXTURE, days: [] };
    expect(keyOf(Object.fromEntries(log.open.map(({ key }) => [key, { at: NOW }])), log)).toBeNull();
  });
});
