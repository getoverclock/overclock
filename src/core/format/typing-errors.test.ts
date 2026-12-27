import { allowedErrors, letterBits, NearlyIndex, startsNearly, typedWord } from './typing-errors';

const nearly = (typed: string, word: string): boolean => startsNearly(word, letterBits(word), typedWord(typed));

/** The same question answered the slow and plain way: the full table for every start of the word. */
function slowly(typed: string, word: string): boolean {
  const table = Array.from({ length: word.length + 1 }, (_, i) =>
    Array.from({ length: typed.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  const at = (i: number, j: number): number => table[i]?.[j] ?? Infinity;
  for (let i = 1; i <= word.length; i++)
    for (let j = 1; j <= typed.length; j++) {
      const swapped = i > 1 && j > 1 && word[i - 1] === typed[j - 2] && word[i - 2] === typed[j - 1];
      const line = table[i];
      if (line)
        line[j] = Math.min(
          at(i - 1, j) + 1,
          at(i, j - 1) + 1,
          at(i - 1, j - 1) + Number(word[i - 1] !== typed[j - 1]),
          swapped ? at(i - 2, j - 2) + 1 : Infinity,
        );
    }
  return Math.min(...table.map((line) => line[typed.length] ?? Infinity)) <= allowedErrors(typed.length);
}

describe('startsNearly', () => {
  it.each([
    ['a swap', 'touirst', 'tourist', true],
    ['a missing letter', 'tourst', 'tourist', true],
    ['an extra letter', 'touurist', 'tourist', true],
    ['a wrong letter', 'tourizt', 'tourist', true],
    ['a wrong first letter', 'yourist', 'tourist', true],
    ['a swap in the start of a longer word', 'shbu', 'shubham', true],
    ['two errors in 7 letters', 'touirts', 'tourist', false],
    ['two errors in 8 letters', 'waetrmeln', 'watermelon', true],
    ['three errors in 8 letters', 'wxtxrmxlon', 'watermelon', false],
    ['an error in 3 letters', 'tuo', 'tourist', false],
    ['the plain start of a short text', 'tou', 'tourist', true],
    ['another word', 'graph', 'tourist', false],
  ])('%s: %s for %s', (_, typed, word, expected) => {
    expect(nearly(typed, word)).toBe(expected);
  });

  it('agrees with the full table on many words', () => {
    let seed = 7;
    const random = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
    const word = (length: number): string => Array.from({ length }, () => 'abcde'[random(5)]).join('');
    const answers = new Set<boolean>();
    for (let i = 0; i < 4000; i++) {
      const [typed, other] = [word(3 + random(8)), word(1 + random(12))];
      answers.add(nearly(typed, other));
      expect(nearly(typed, other), `${typed} ${other}`).toBe(slowly(typed, other));
    }
    expect(answers.size).toBe(2);
  });
});

describe('NearlyIndex', () => {
  const index = new NearlyIndex(
    ['Watermelon', 'Codeforces Round 171 (Div. 2)', 'Codeforces Round 172 (Div. 2)', 'Educational Round 9'],
    (name) => name,
  );

  it('finds titles by every word, each with its own errors, in the order of the list', () => {
    expect(index.search('watremelon')).toEqual(['Watermelon']);
    expect(index.search('codefroces round')).toHaveLength(2);
    expect(index.search('eductional rnd')).toEqual([]);
  });

  it('never corrects a number and asks for a word long enough to hold an error', () => {
    expect(index.search('codefroces 171')).toEqual(['Codeforces Round 171 (Div. 2)']);
    expect(index.search('codefroces 173')).toEqual([]);
    expect(index.search('wat')).toEqual([]);
  });
});
