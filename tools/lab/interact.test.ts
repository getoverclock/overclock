import { describe, expect, it } from 'vitest';

import { frameGapStats, parseInteractionStep } from './interact';

describe('lab interact', () => {
  it('reads steps whose selector holds a colon', () => {
    expect(parseInteractionStep('click:li:nth-child(2) > button')).toEqual({
      kind: 'click',
      target: 'li:nth-child(2) > button',
    });
    expect(parseInteractionStep('type:univ')).toEqual({ kind: 'type', text: 'univ' });
    expect(parseInteractionStep('press:Control+k')).toEqual({ kind: 'press', key: 'Control+k' });
    expect(parseInteractionStep('wait:500')).toEqual({ kind: 'wait', target: '500' });
  });

  it('refuses an unknown step and a step without a value', () => {
    expect(parseInteractionStep('drag:.a:hover > b:-200')).toEqual({ kind: 'drag', target: '.a:hover > b', by: -200 });
    expect(() => parseInteractionStep('drag:.handle')).toThrow(/a selector and a distance/);
    expect(() => parseInteractionStep('swipe:.x')).toThrow(/unknown step/);
    expect(() => parseInteractionStep('click')).toThrow(/needs a value/);
  });

  it('counts frames that took longer than two frames at 60 Hz', () => {
    expect(frameGapStats([16.7, 16.6, 50, 34, 33])).toEqual({ slowFrames: 2, worstFrameGapMs: 50 });
    expect(frameGapStats([])).toEqual({ slowFrames: 0, worstFrameGapMs: 0 });
  });
});
