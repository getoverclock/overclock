import { describe, expect, it } from 'vitest';

import { OutsideTextError } from '@/core/features/error-log';

import { addErrors, type ErrorReport, errorReport, scrubMessage, withoutSent } from './error-report';

const PACKAGE = 'chrome-extension://abcdef/';

function errorAt(message: string, ...frames: string[]): Error {
  const error = new TypeError(message);
  error.stack = [`TypeError: ${message}`, ...frames.map((frame) => `    at ${frame}`)].join('\n');
  return error;
}

const own = (line: number): string => `run (${PACKAGE}content-scripts/codeforces.js:${String(line)}:7)`;

describe('scrubMessage', () => {
  it.each([
    ['Unexpected token \'i\', "int main() {" is not valid JSON', 'Unexpected token'],
    ['Cannot read “tourist” here', 'Cannot read'],
    ['bad answer from https://codeforces.com/profile/tourist now', 'bad answer from  now'],
    ['contest 2294 row 12', 'contest # row 12'],
    ['<b>näme</b> = 5%', 'bnmeb  5'],
  ])('%s', (message, expected) => {
    expect(scrubMessage(message)).toBe(expected);
  });

  it('keeps at most 80 characters', () => {
    expect(scrubMessage('word '.repeat(40)).length).toBeLessThanOrEqual(80);
  });
});

describe('errorReport', () => {
  it('names the feature, the error and up to three places in the package', () => {
    const error = errorAt('no node', own(1), 'https://codeforces.com/js/a.js:1:1', own(2), own(3), own(4));
    expect(errorReport('zen-mode', error, PACKAGE)).toEqual({
      f: 'zen-mode',
      n: 'TypeError',
      m: 'no node',
      at: [
        'content-scripts/codeforces.js:1:7',
        'content-scripts/codeforces.js:2:7',
        'content-scripts/codeforces.js:3:7',
      ],
      k: 1,
    });
  });

  it('looks past built-in frames, which have no file', () => {
    expect(errorReport('popup', errorAt('x', 'JSON.parse (<anonymous>)', own(1)), PACKAGE)?.at).toHaveLength(1);
  });

  it('drops errors of Codeforces, of other extensions and values that are not errors', () => {
    expect(errorReport('unknown', errorAt('x', 'f (https://codeforces.com/a.js:1:1)', own(1)), PACKAGE)).toBeNull();
    expect(errorReport('unknown', errorAt('x', 'f (chrome-extension://other/a.js:1:1)'), PACKAGE)).toBeNull();
    expect(errorReport('unknown', 'text', PACKAGE)).toBeNull();
  });

  it('leaves out a message that holds text from outside', () => {
    const error = new OutsideTextError('handle: User with handle tourist not found');
    error.stack = `OutsideTextError: x\n    at ${own(1)}`;
    expect(errorReport('hover-cards', error, PACKAGE)).toMatchObject({ n: 'OutsideTextError', m: '' });
  });

  it('gives a source with other characters no name', () => {
    expect(errorReport('adapter x', errorAt('x', own(1)), PACKAGE)?.f).toBe('unknown');
  });
});

describe('addErrors', () => {
  const report = (m: string, k = 1): ErrorReport => ({ f: 'popup', n: 'Error', m, at: [], k });

  it('counts equal errors together, at most 20 times', () => {
    let list = addErrors([], [report('a'), report('a'), report('b')]);
    expect(list).toEqual([report('a', 2), report('b')]);
    for (let i = 0; i < 40; i++) list = addErrors(list, [report('a')]);
    expect(list[0]?.k).toBe(20);
  });

  it('keeps at most 10 kinds', () => {
    const many = Array.from({ length: 15 }, (_, i) => report(`error ${String.fromCharCode(97 + i)}`));
    expect(addErrors([], many)).toHaveLength(10);
  });

  it('keeps what came after the ping left', () => {
    expect(withoutSent([report('a', 5), report('b'), report('c')], [report('a', 3), report('b')])).toEqual([
      report('a', 2),
      report('c'),
    ]);
  });
});
