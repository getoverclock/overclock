import { type MarkFrame, pressTimes } from './bar-press';

const frame = (at: number, left: number, look = 'Problemset', width = 60): MarkFrame => ({
  at,
  left,
  width,
  shown: true,
  ends: left === 180 ? 1130 : 0,
  tab: { left: look === 'Problemset' ? 100 : 300, width: 60, look },
  moves: left === 100 || left === 300 ? [] : ['transform'],
});

describe('pressTimes', () => {
  it('counts from the press to the first change and to the frame from which the mark stays', () => {
    const old = [frame(990, 100), frame(1006, 100), frame(1022, 180, 'Contests'), frame(1150, 300, 'Contests')];
    expect(
      pressTimes({
        press: 1000,
        pages: [
          { path: '/problemset', frames: old },
          { path: '/contests', frames: [frame(1700, 270, 'Contests', 0), frame(1716, 300, 'Contests')] },
        ],
      }),
    ).toEqual({ change: 22, rest: 130, replay: 0, miss: 0, endLook: 'Contests', moves: ['transform'] });
  });

  it('sees a mark that waits for the next page and moves there', () => {
    const pages = [
      { path: '/problemset', frames: [frame(990, 100), frame(1600, 100)] },
      { path: '/contests', frames: [frame(1700, 100, 'Contests'), frame(1900, 300, 'Contests')] },
    ];
    expect(pressTimes({ press: 1000, pages })).toMatchObject({ change: 700, rest: 900, replay: 200 });
  });

  it('has no times when nothing changed', () => {
    const pages = [{ path: '/problemset', frames: [frame(990, 100), frame(1600, 100)] }];
    expect(pressTimes({ press: 1000, pages })).toMatchObject({ change: null, rest: null, replay: 0 });
  });
});
