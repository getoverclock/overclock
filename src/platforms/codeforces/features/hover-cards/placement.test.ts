import { describe, expect, it } from 'vitest';

import { CARD_GAP, placeCard, VIEWPORT_MARGIN } from './placement';

const viewport = { width: 1440, height: 900 };
const card = { width: 320, height: 180 };

describe('placeCard', () => {
  it('goes below the link, left aligned, with the gap', () => {
    expect(placeCard({ left: 100, top: 200, width: 80, height: 20 }, card, viewport)).toEqual({
      left: 100,
      top: 220 + CARD_GAP,
      side: 'below',
    });
  });

  it('flips above near the bottom edge', () => {
    const placement = placeCard({ left: 100, top: 850, width: 80, height: 20 }, card, viewport);
    expect(placement).toEqual({ left: 100, top: 850 - CARD_GAP - 180, side: 'above' });
  });

  it('shifts left near the right edge', () => {
    const placement = placeCard({ left: 1400, top: 200, width: 30, height: 20 }, card, viewport);
    expect(placement.left).toBe(1440 - VIEWPORT_MARGIN - 320);
  });

  it('stays below when neither side fits but below has more room', () => {
    const placement = placeCard({ left: 0, top: 100, width: 30, height: 20 }, { width: 320, height: 1000 }, viewport);
    expect(placement.side).toBe('below');
    expect(placement.left).toBe(VIEWPORT_MARGIN);
  });

  it('stays on the side it is on when the card grows or shrinks, with its near edge in place', () => {
    const link = { left: 100, top: 500, width: 80, height: 20 };
    for (const height of [60, 240]) {
      expect(placeCard(link, { width: 320, height }, viewport, CARD_GAP, 'above').top + height).toBe(500 - CARD_GAP);
      expect(placeCard(link, { width: 320, height }, viewport, CARD_GAP, 'below').top).toBe(520 + CARD_GAP);
    }
  });
});
