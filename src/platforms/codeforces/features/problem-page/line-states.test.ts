import { codeLanguage, plainText } from './code-languages';
import * as highlighter from './highlighter';
import { lineEdit, LineStates } from './line-states';

const cpp = () => codeLanguage('GNU G++23') ?? plainText();

const statesOf = (states: LineStates, count: number): string[] =>
  Array.from({ length: count }, (_, i) => states.before(i));

function read(lines: readonly string[]): string[] {
  const states = new LineStates(cpp());
  states.setLines(lines);
  states.readTo(lines.length);
  return statesOf(states, lines.length);
}

describe('lineEdit', () => {
  it('finds the one range that changed', () => {
    expect(lineEdit(['a', 'b', 'c'], ['a', 'x', 'y', 'c'])).toEqual({ start: 1, removed: 1, added: 2 });
    expect(lineEdit(['a', 'a'], ['a', 'a', 'a'])).toEqual({ start: 2, removed: 0, added: 1 });
    expect(lineEdit(['a'], ['a'])).toEqual({ start: 1, removed: 0, added: 0 });
  });
});

describe('LineStates', () => {
  const FILE = ['int a;', '/* one', 'two', 'three */', ...Array.from({ length: 500 }, (_, i) => `int x${i};`)];

  it('reads on after an edit only until the state is the same as before', () => {
    const states = new LineStates(cpp());
    states.setLines(FILE);
    states.readTo(FILE.length);
    const reads = vi.spyOn(highlighter, 'stateAfterLine');

    states.setLines(FILE.with(2, 'two and more'));
    expect(states.readTo(FILE.length)).toBe(true);
    expect(reads.mock.calls.map(([line]) => line)).toEqual(['two and more', 'three */']);

    // The comment closes earlier, and the line behind it ends as before: with nothing open.
    reads.mockClear();
    states.setLines(FILE.with(2, 'two */'));
    states.readTo(FILE.length);
    expect(reads.mock.calls.map(([line]) => line)).toEqual(['two */', 'three */']);
    expect(statesOf(states, 6)).toEqual(['', '', 'c0:1', '', '', '']);
    reads.mockRestore();
  });

  it('knows nothing for certain behind the line it stopped at', () => {
    const states = new LineStates(cpp());
    states.setLines(['/*', ...FILE]);
    expect(states.readTo(400, () => true)).toBe(false);
    expect(states.read).toBe(64);
    expect(states.before(200)).toBe('');
    expect(states.readTo(400)).toBe(true);
  });

  it('gives the same states as a fresh read after any run of edits', () => {
    const pieces = ['/*', '*/', 'int a;', 'R"x(', ')x"', '"/*"', '// */', '', 'R"(', ')"'];
    let seed = 7;
    const random = (below: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    const states = new LineStates(cpp());
    let lines: string[] = [];
    for (let round = 0; round < 2000; round++) {
      const added = Array.from({ length: random(4) }, () => pieces[random(pieces.length)] ?? '');
      lines = lines.toSpliced(random(lines.length + 1), random(4), ...added);
      states.setLines(lines);
      // Often stops half way, as the editor does.
      const to = random(3) ? random(lines.length + 1) : lines.length;
      states.readTo(to);
      expect(statesOf(states, to)).toEqual(read(lines).slice(0, to));
    }
  });
});
