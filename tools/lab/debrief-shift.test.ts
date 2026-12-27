import { movedAfterPaint, type Recording } from './debrief-shift';

const BEFORE = {
  t: 100,
  pageHeight: 1065,
  table: 198,
  under: 448,
  gap: 12,
  settled: true,
  columnEnd: 697,
  closing: false,
  debrief: 'none',
} as const;

function recording(patch: Partial<Recording>): Recording {
  return { parsedAt: 200, firstPaint: 120, loadAt: 300, shifts: [], frames: [BEFORE], ...patch };
}

describe('debrief shift check', () => {
  it('passes a card that closes the column and a card whose room was kept', () => {
    const closing = { ...BEFORE, t: 7000, pageHeight: 1320, closing: true, debrief: 'shown' } as const;
    expect(movedAfterPaint(recording({ frames: [BEFORE, closing] }), true)).toEqual([]);
    const kept = { ...BEFORE, under: 814, gap: 378, columnEnd: 1062, pageHeight: 1320, debrief: 'loading' } as const;
    const filled = { ...kept, t: 7000, debrief: 'shown' } as const;
    expect(movedAfterPaint(recording({ frames: [kept, filled] }), true)).toEqual([]);
  });

  it('names every block a late card under the table moves', () => {
    const pushed = {
      ...BEFORE,
      t: 7000,
      under: 814,
      gap: 378,
      columnEnd: 1062,
      pageHeight: 1320,
      debrief: 'shown',
    } as const;
    const shifts = [{ t: 7001, value: 0.06, moved: [] }];
    const problems = movedAfterPaint(recording({ frames: [BEFORE, pushed], shifts }), true);
    expect(problems.map((problem) => problem.replace(/ by.*| is.*/, ''))).toEqual([
      'the space under the table changed',
      'the first native block under the table moved',
      'the end of the native content column moved',
      'the page height changed without a debrief card at the column end',
      'layout shift 0.0600',
    ]);
  });

  it('does not blame the card for the images that make the native rows taller', () => {
    const early = { ...BEFORE, under: 395, settled: false } as const;
    const filled = { ...BEFORE, t: 260, debrief: 'shown' } as const;
    expect(movedAfterPaint(recording({ frames: [early, filled] }), true)).toEqual([]);
    const pushedToo = { ...filled, under: 814, gap: 378 };
    expect(movedAfterPaint(recording({ frames: [early, pushedToo] }), true)).toEqual([
      'the space under the table changed by 366 px',
    ]);
  });

  it('fails when room is held while debriefs are off', () => {
    expect(movedAfterPaint(recording({}), true, 'none')).toEqual([]);
    const held = { ...BEFORE, debrief: 'loading' } as const;
    expect(movedAfterPaint(recording({ frames: [held] }), true, 'none')).toHaveLength(1);
  });

  it('measures a palette look from the parsed page, whose skin moves blocks after the first paint', () => {
    const parsed = { ...BEFORE, t: 210, table: 141, under: 500 } as const;
    const closing = { ...parsed, t: 7000, closing: true, debrief: 'shown' } as const;
    const frames = [BEFORE, parsed, closing];
    expect(movedAfterPaint(recording({ frames }), false)).toEqual([]);
    expect(movedAfterPaint(recording({ frames }), true)).not.toEqual([]);
  });
});
