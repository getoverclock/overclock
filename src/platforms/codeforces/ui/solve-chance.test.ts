import { solveChanceClass } from './solve-chance';

describe('solveChanceClass', () => {
  it.each([
    [0.9, ' is-high'],
    [0.7, ' is-high'],
    [0.5, ' is-mid'],
    [0.3, ' is-mid'],
    [0.29, ' is-low'],
  ])('colors %f as%s', (probability, className) => {
    expect(solveChanceClass(probability, false)).toBe(className);
  });

  it('marks vague chances whatever the value', () => {
    expect(solveChanceClass(0.9, true)).toBe(' is-vague');
  });
});
