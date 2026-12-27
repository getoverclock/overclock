import { practiceBand } from './practice-band';

describe('practiceBand', () => {
  it('spans 100 below to 200 above the rating rounded to 100', () => {
    expect(practiceBand(1549)).toEqual([1400, 1700]);
    expect(practiceBand(1550)).toEqual([1500, 1800]);
  });

  it('never goes under 800', () => {
    expect(practiceBand(450)).toEqual([800, 1000]);
    expect(practiceBand(3450)).toEqual([3400, 3500]);
    expect(practiceBand(3979)).toEqual([3400, 3500]);
  });

  it('centers on 1200 without a rating', () => {
    expect(practiceBand(0)).toEqual([1100, 1400]);
  });
});
