import { isPageOfRequest, languageDoubt, MAX_CODE_BYTES, readEditorRequest } from './request';

const sourceCode = 'int main() {}\n';
const read = (url: unknown, code: unknown = sourceCode): unknown => readEditorRequest({ url, sourceCode: code });

describe('a submission from the editor', () => {
  it.each([
    ['https://codeforces.com/contest/1932/problem/C', '/contest/1932/problem/C', '1932C'],
    ['https://codeforces.com/problemset/problem/1932/C', '/problemset/problem/1932/C', '1932C'],
    ['https://codeforces.com/gym/104114/problem/A', '/gym/104114/problem/A', '104114A'],
    ['https://m1.codeforces.com/contest/1932/problem/C/', '/contest/1932/problem/C', '1932C'],
    ['https://codeforces.com/contest/1932/problem/C?f0a28=1#x', '/contest/1932/problem/C', '1932C'],
  ])('leads from %s to a path that is built here', (url, path, key) => {
    expect(read(url)).toEqual({ path, key, code: sourceCode });
  });

  it.each([
    'https://codeforces.com.example.org/contest/1932/problem/C',
    'https://example.org/codeforces.com/contest/1932/problem/C',
    'https://codeforces.com@example.org/contest/1932/problem/C',
    'https://codeforces.com:8443/contest/1932/problem/C',
    'https://atcoder.jp/contests/abc300/tasks/abc300_a',
    'https://codeforces.com/contest/1932/submit',
    'https://codeforces.com/contest/1932/problem/C/../../../../logout',
    'https://codeforces.com/',
    'javascript:alert(1)//codeforces.com/contest/1932/problem/C',
    '/contest/1932/problem/C',
    `https://codeforces.com/contest/1932/problem/C?${'x'.repeat(500)}`,
    42,
    null,
    undefined,
  ])('is refused for the address %s', (url) => {
    expect(read(url)).toEqual({ refusal: 'The file in VS Code does not belong to a problem on codeforces.com.' });
  });

  it.each([null, undefined, 'text', 7, []])('is refused as the message %s', (message) => {
    expect(readEditorRequest(message)).toHaveProperty('refusal');
  });

  it('is refused without code and over the limit of Codeforces, counted in bytes', () => {
    const url = 'https://codeforces.com/contest/1932/problem/C';
    expect(read(url, ' \n')).toEqual({ refusal: 'The code for 1932C is empty.' });
    expect(read(url, { toString: () => 'x' })).toEqual({ refusal: 'The code for 1932C is empty.' });
    expect(MAX_CODE_BYTES).toBe(65_536);
    expect(read(url, 'x'.repeat(MAX_CODE_BYTES))).toHaveProperty('code');
    expect(read(url, 'x'.repeat(MAX_CODE_BYTES + 1))).toHaveProperty('refusal');
    expect(read(url, 'é'.repeat(MAX_CODE_BYTES / 2 + 1))).toHaveProperty('refusal');
  });

  it('gets the line ends of a text field', () => {
    expect(read('https://codeforces.com/contest/1932/problem/C', 'a\r\nb\rc')).toMatchObject({ code: 'a\nb\nc' });
  });
});

describe('the page of a request', () => {
  const contest = { path: '/contest/1932/problem/C', key: '1932C' };

  it('is the contest page or the problemset page of the same problem', () => {
    expect(isPageOfRequest('/contest/1932/problem/C', contest)).toBe(true);
    expect(isPageOfRequest('/problemset/problem/1932/C', contest)).toBe(true);
    expect(isPageOfRequest('/contest/1932/problem/D', contest)).toBe(false);
    expect(isPageOfRequest('/contest/1932', contest)).toBe(false);
  });

  it('is only the same gym or group, because a submission counts there', () => {
    const group = { path: '/group/abcDEF/contest/1932/problem/C', key: '1932C' };
    expect(isPageOfRequest('/group/abcDEF/contest/1932/problem/C', group)).toBe(true);
    expect(isPageOfRequest('/contest/1932/problem/C', group)).toBe(false);
    expect(isPageOfRequest('/group/abcDEF/contest/1932/problem/C', contest)).toBe(false);
  });
});

describe('the doubt about the language', () => {
  it('speaks only of code that is clearly in another language', () => {
    expect(languageDoubt('#include <cstdio>', 'Python 3')).toBe('This looks like C++ code.');
    expect(languageDoubt('import sys\nprint(1)', 'GNU G++23 14.2 (64 bit, msys2)')).toBe(
      'This looks like Python code.',
    );
    expect(languageDoubt('#include <cstdio>', 'GNU G++23 14.2 (64 bit, msys2)')).toBeNull();
    expect(languageDoubt('import sys\nprint(1)', 'PyPy 3.10')).toBeNull();
    expect(languageDoubt('print(1)', 'GNU G++23')).toBeNull();
  });
});
