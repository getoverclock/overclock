import { firstFrameFaults, type MarkLook } from './home-mark';

const look = (mark: string | null, firstTab: number | null = 210): MarkLook => ({ at: 0, mark, firstTab });

describe('the frames of a load', () => {
  it('passes when the first frame of the bar holds the saved mark', () => {
    expect(firstFrameFaults([look('brush')], 'brush', true)).toEqual([]);
  });

  it('fails when the saved mark comes a frame after the bar', () => {
    const faults = firstFrameFaults([look(null, 90), look('brush')], 'brush', true);
    expect(faults).toContain('the first frame of the bar holds null, not brush');
    expect(faults).toContain('the first tab moves 1 times: 90, 210 px');
  });

  it('lets the slot stay empty once while the first page of all waits for the drawing', () => {
    expect(firstFrameFaults([look(null, 90), look('brush')], 'brush', false)).toEqual([]);
  });

  it('fails when a frame shows the default before the saved mark, on the first page too', () => {
    expect(firstFrameFaults([look('ringside'), look('brush')], 'brush', false)).toEqual([
      'a frame shows ringside, which nobody chose',
    ]);
  });

  it('fails when the bar never comes or ends without the mark', () => {
    expect(firstFrameFaults([], 'brush', true)).toEqual(['the page never drew the bar']);
    expect(firstFrameFaults([look(null)], 'brush', false)).toEqual(['the bar ends with null, not brush']);
  });
});
