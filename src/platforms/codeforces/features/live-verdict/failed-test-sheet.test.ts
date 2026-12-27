import {
  checkerTokenNumber,
  countTokens,
  firstDifferentLine,
  isSubmissionPage,
  submitBoxRoom,
} from './failed-test-sheet';

describe('firstDifferentLine', () => {
  it('finds the first line that differs, ignoring surrounding spaces', () => {
    expect(firstDifferentLine('1\n2\n3', '1 \n2\n4')).toBe(2);
    expect(firstDifferentLine('1\n2', '1\n2\n3')).toBe(2);
  });

  it('returns -1 when the outputs match', () => {
    expect(firstDifferentLine('YES\n', 'YES\n')).toBe(-1);
  });

  it('returns -1 when the difference is in text Codeforces cut', () => {
    expect(firstDifferentLine('1 2 3...', '1 2 4 5')).toBe(-1);
  });
});

describe('checkerTokenNumber', () => {
  it('reads the token number from the checker message', () => {
    expect(checkerTokenNumber('wrong answer 1st numbers differ - expected: 3, found: 4 [12th token]')).toBe(12);
    expect(checkerTokenNumber('ok 3 numbers')).toBe(0);
  });
});

describe('countTokens', () => {
  it('counts tokens without the cut mark', () => {
    expect(countTokens('1 2\n3 4...')).toBe(4);
    expect(countTokens('  ')).toBe(0);
  });
});

describe('isSubmissionPage', () => {
  it('matches only the page of the same submission', () => {
    expect(isSubmissionPage('/contest/1915/submission/240000001', '240000001')).toBe(true);
    expect(isSubmissionPage('/problemset/submission/1915/240000001/', '240000001')).toBe(true);
    expect(isSubmissionPage('/contest/1915/submission/240000002', '240000001')).toBe(false);
    expect(isSubmissionPage('/contest/1915/problem/F', '240000001')).toBe(false);
  });
});

describe('submitBoxRoom', () => {
  it('narrows a submit box that reaches under the sheet, as at a 1331 px window', () => {
    expect(submitBoxRoom({ left: 30, width: 935 }, 899, 16)).toBe(853);
  });

  it('leaves a box that ends left of the sheet alone, and never goes under 320 px', () => {
    expect(submitBoxRoom({ left: 30, width: 600 }, 899, 16)).toBeNull();
    expect(submitBoxRoom({ left: 30, width: 600 }, 300, 16)).toBe(320);
  });
});
