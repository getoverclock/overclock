import { axisTicks, linearScale } from './chart-kit';
import { voice } from './voice';

describe('linearScale', () => {
  it('maps the domain onto the range, also reversed', () => {
    const y = linearScale(0, 100, 200, 0);
    expect(y(0)).toBe(200);
    expect(y(25)).toBe(150);
    expect(y(100)).toBe(0);
  });

  it('does not divide by zero on an empty domain', () => {
    expect(linearScale(5, 5, 0, 10)(5)).toBe(0);
  });
});

describe('axisTicks', () => {
  it('picks round steps', () => {
    expect(axisTicks(1130, 1870)).toEqual([1200, 1400, 1600, 1800]);
    expect(axisTicks(0, 1, 4)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(axisTicks(-170, 230, 6)).toEqual([-100, 0, 100, 200]);
  });

  it('returns one tick for a single value', () => {
    expect(axisTicks(3, 3)).toEqual([3]);
  });
});

describe('voice', () => {
  it('speaks to the user on their own profile and about the handle elsewhere', () => {
    const own = voice({ handle: 'tourist', viewingSelf: true });
    const other = voice({ handle: 'tourist', viewingSelf: false });
    expect(`${own.You} solve${own.s} at ${own.your} level`).toBe('You solve at your level');
    expect(`${other.You} solve${other.s} at ${other.your} level`).toBe("tourist solves at tourist's level");
  });
});
