import { shortLength, timeUntil } from './contest-facts';

describe('shortLength', () => {
  it.each([
    ['02:00', '2h'],
    ['02:15', '2h 15m'],
    ['00:45', '45m'],
    ['14:00:00', '14d'],
    ['1:02:30', '1d 2h 30m'],
    [' 03:00 ', '3h'],
    ['unknown', 'unknown'],
  ])('%s is %s', (native, short) => {
    expect(shortLength(native)).toBe(short);
  });
});

describe('timeUntil', () => {
  const second = 1000;
  const day = 86_400 * second;
  it.each([
    [-5 * second, '00:00'],
    [59 * second, '00:59'],
    [38 * 60 * second + 46 * second, '38:46'],
    [3600 * second - 1, '1h'],
    [16 * 3600 * second + 38 * 60 * second + 55 * second, '16h 38m'],
    [day - second, '23h 59m'],
    [2 * day + 22 * 3600 * second + 9 * 60 * second, '2d 22h'],
    [day + 9 * 60 * second, '1d'],
    [14 * day, '14d'],
  ])('%d ms is %s', (milliseconds, text) => {
    expect(timeUntil(milliseconds)).toBe(text);
  });
});
