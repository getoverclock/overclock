import { headingRepeatsHead } from './page-heading';

describe('headingRepeatsHead', () => {
  it.each([
    ['Submit solution', ['Problemset', 'Submit Code'], true],
    ['Recent actions', ['Recent actions', ''], true],
    ['Top Recent Blog Posts', ['Top', 'Posts'], true],
    ['Courses', ['EDU', 'Courses'], true],
    ['Codeforces Round 1139 (Div. 2)', ['Problemset', 'Submit Code'], false],
    ['You are out of competition in Codeforces Round 1139', ['Codeforces Round 1139', 'Submit'], false],
    ['Submit: closed', ['Problemset', 'Submit Code'], false],
    ['', ['Home', ''], false],
    ['Submit solution, out of competition', ['Problemset', 'Submit Code'], false],
    ['Courses are closed until Monday', ['EDU', 'Courses'], false],
  ] as const)('%s against %j is %s', (heading, names, repeats) => {
    expect(headingRepeatsHead(heading, names)).toBe(repeats);
  });
});
