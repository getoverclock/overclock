import { isSubmissionPage, submitBoxRoom } from './failed-test-sheet';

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
