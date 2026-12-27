import { describe, expect, it } from 'vitest';

import { faultsOfLoads, movedEdges } from './first-paint-still';

describe('first paint still check', () => {
  it('passes when every edge stays where its first frame drew it, up to rounding', () => {
    expect(movedEdges({ 'table top': [{ at: 110, px: 180, inWindow: true }], 'first aside box top': [] })).toEqual([]);
    expect(
      movedEdges({
        'table top': [
          { at: 110, px: 180, inWindow: true },
          { at: 140, px: 180.4, inWindow: true },
        ],
      }),
    ).toEqual([]);
  });

  it('leaves out a move below the window', () => {
    const below = (px: number, at: number) => ({ at, px, inWindow: px < 900 });
    expect(movedEdges({ 'first aside box top': [below(2041, 110), below(2053, 200)] })).toEqual([]);
    expect(movedEdges({ 'first aside box top': [below(493, 110), below(2053, 200)] })).toHaveLength(1);
  });

  it('leaves out an edge that the page without Overclock moves too', () => {
    const at = (px: number) => ({ at: 100, px, inWindow: true });
    const load = { 'first aside box top': [at(158.5), at(172.5)], 'problem head tools left': [at(675.5), at(761.3)] };
    expect(faultsOfLoads([load])).toHaveLength(2);
    expect(faultsOfLoads([load], [{ 'first aside box top': [at(158.5), at(172.5)] }])).toEqual([
      'load 1: problem head tools left moved from 675.5 to 761.3 px at 100 ms',
    ]);
    expect(faultsOfLoads([load], [{ 'first aside box top': [at(158.5)] }])).toHaveLength(2);
  });

  it('names each edge that moves, with its places and the time', () => {
    const track = [
      { at: 110, px: 350, inWindow: true },
      { at: 281.6, px: 338, inWindow: true },
    ];
    expect(movedEdges({ 'table top': track, 'first aside box top': [{ at: 110, px: 140, inWindow: true }] })).toEqual([
      'table top moved from 350 to 338 px at 282 ms',
    ]);
  });
});
