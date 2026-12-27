import { decidingSlot, type FunnelSlot, slotsShown, speedLeak } from './contest-funnel';

const slot = (name: string, n: number, s: number, med: number | null): FunnelSlot => ({
  slot: name,
  n,
  s,
  mins: [],
  p: (s + 1) / (n + 2),
  med,
});

describe('slotsShown', () => {
  const slots = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((name) => slot(name, 20, 10, 30));
  const names = (deciding: FunnelSlot | null): string =>
    slotsShown(slots, deciding)
      .map((f) => f.slot)
      .join('');

  it('lists six slots, with a later deciding slot in place of the sixth', () => {
    expect(names(null)).toBe('ABCDEF');
    expect(names(slots[2] ?? null)).toBe('ABCDEF');
    expect(names(slots[7] ?? null)).toBe('ABCDEH');
  });
});

describe('decidingSlot and speedLeak', () => {
  const slots = [slot('A', 20, 20, 8), slot('B', 20, 17, 30), slot('C', 20, 9, 70), slot('D', 4, 2, 100)];

  it('picks the slot with the most spread among slots seen 5+ times', () => {
    expect(decidingSlot(slots)?.slot).toBe('C');
    expect(decidingSlot([slot('A', 4, 2, 5)])).toBeNull();
  });

  it('has nothing to train where every slot was solved every time', () => {
    expect(decidingSlot([slot('A', 20, 20, 8), slot('B', 20, 20, 12)])).toBeNull();
  });

  it('flags the slot before it when its median solve is at minute 25 or later', () => {
    expect(speedLeak(slots, decidingSlot(slots))?.slot).toBe('B');
    expect(speedLeak([slot('A', 20, 20, 8), slot('B', 20, 9, 40)], slot('B', 20, 9, 40))).toBeNull();
  });
});
