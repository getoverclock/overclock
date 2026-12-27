import { describe, expect, it } from 'vitest';

import { growthPerRound } from './retained';

const held = (round: number, nodes: number, listeners: number, heapMb: number) => ({ round, nodes, listeners, heapMb });

describe('lab retained', () => {
  it('passes a surface that keeps something once, whatever its size', () => {
    const readings = [held(1, 5000, 300, 9), held(15, 9000, 420, 14), held(30, 9004, 421, 14.1)];
    expect(growthPerRound(readings).faults).toEqual([]);
  });

  it('names what grows with every round', () => {
    const { perRound, faults } = growthPerRound([
      held(1, 5000, 300, 9),
      held(10, 5900, 390, 10),
      held(20, 6900, 490, 11),
    ]);
    expect(perRound).toEqual({ heapKb: 100, nodes: 100, listeners: 10 });
    expect(faults).toHaveLength(3);
  });

  it('refuses readings that leave no rounds to judge', () => {
    expect(() => growthPerRound([held(1, 1, 1, 1)])).toThrow(/needs readings/);
  });
});
