import { minorTicks, rankAt, rankBands, ratingRange, readContest, thresholdTicks, timeTicks } from './model';

describe('rating graph model', () => {
  it('puts each rating in its rank, thresholds included', () => {
    expect(rankAt(0).id).toBe('newbie');
    expect(rankAt(1199).id).toBe('newbie');
    expect(rankAt(1200).id).toBe('pupil');
    expect(rankAt(1424).id).toBe('specialist');
    expect(rankAt(1600).id).toBe('expert');
    expect(rankAt(2299).id).toBe('master');
    expect(rankAt(2300).id).toBe('international-master');
    expect(rankAt(2599).id).toBe('grandmaster');
    expect(rankAt(2600).id).toBe('international-grandmaster');
    expect(rankAt(4009).id).toBe('legendary-grandmaster');
    expect(rankAt(-50).id).toBe('newbie');
  });

  it('shows 200 of the next rank above the best rating and 100 under the lowest', () => {
    expect(ratingRange([398, 1527, 1424])).toEqual({ min: 200, max: 1800 });
    expect(ratingRange([398, 908])).toEqual({ min: 200, max: 1400 });
    expect(ratingRange([1500, 4009])).toEqual({ min: 1400, max: 4300 });
    expect(ratingRange([50])).toEqual({ min: 0, max: 1400 });
  });

  it('ticks only the thresholds strictly inside the range', () => {
    expect(thresholdTicks(200, 1800)).toEqual([1200, 1400, 1600]);
    expect(thresholdTicks(1200, 1600)).toEqual([1400]);
    expect(thresholdTicks(1400, 4300)).toEqual([1600, 1900, 2100, 2300, 2400, 2600, 3000]);
    expect(thresholdTicks(300, 1100)).toEqual([]);
  });

  it('adds minor ticks only inside bands taller than 80 px', () => {
    expect(minorTicks(200, 1300, 216 / 1100)).toEqual([400, 600, 800, 1000]);
    expect(minorTicks(1300, 1800, 0.5)).toEqual([1500, 1700]);
    expect(minorTicks(1300, 1800, 0.4)).toEqual([]);
    expect(minorTicks(0, 4300, 0.1)).toEqual([400, 800, 3200, 3600, 4000]);
  });

  it('lists the bands of a range from the bottom, clipped to it', () => {
    const bands = rankBands(200, 1800).map(({ rank, from, to }) => [rank.id, from, to]);
    expect(bands).toEqual([
      ['newbie', 200, 1200],
      ['pupil', 1200, 1400],
      ['specialist', 1400, 1600],
      ['expert', 1600, 1800],
    ]);
    expect(rankBands(3500, 4300).map(({ rank, from, to }) => [rank.id, from, to])).toEqual([
      ['legendary-grandmaster', 3500, 4300],
    ]);
  });

  it('reads a contest row of the inline graph data', () => {
    const row = [
      1744558500000,
      398,
      2094,
      'Codeforces Round 1017 (Div. 4)',
      '',
      398,
      14048,
      '/contest/2094/standings/participant/208223664#p208223664',
      'newbie',
      'newbie',
      '17370140',
      'Codeforces Round 1017 (Div. 4)',
    ];
    expect(readContest(row)).toEqual({
      time: 1744558500000,
      rating: 398,
      change: 398,
      place: 14048,
      name: 'Codeforces Round 1017 (Div. 4)',
      url: '/contest/2094/standings/page/71#p208223664',
      rated: true,
    });
    expect(readContest([1, 1500, 1, 'x', '', 0, -1, '/c'])?.rated).toBe(false);
    expect(readContest([1, 1500, 7, 'x', '', 0, -1, '/contest/7/standings/participant/9#p9'])?.url).toBe(
      '/contest/7/standings',
    );
    expect(readContest([1, 1500, 7, 'x', '', 0, 200, '/contest/7/standings/participant/9#p9'])?.url).toBe(
      '/contest/7/standings/page/1#p9',
    );
    expect(readContest(['not a time', 1500])).toBeNull();
  });

  it('labels month starts far enough apart for the width', () => {
    const start = Date.UTC(2021, 6, 15);
    const end = Date.UTC(2024, 1, 10);
    const ticks = timeTicks(start, end, 1200);
    expect(ticks[0]?.label).toBe('Oct 2021');
    expect(ticks.every((tick) => tick.time >= start && tick.time <= end)).toBe(true);
    const years = timeTicks(Date.UTC(2010, 1, 1), Date.UTC(2026, 10, 1), 1200);
    expect(years.map((tick) => tick.label)).toEqual(['2012', '2014', '2016', '2018', '2020', '2022', '2024', '2026']);
  });
});
