import { describe, expect, it } from 'vitest';

import { MOST_GROWTH, type TimeByLength, timeByLength } from '@@/tools/test-setup/time-growth';

import { applyEdit } from './text-edits';
import { findCode, findProblems, lineOf, looksLikeCode, looksRussian } from './text-problems';

/** Texts that went to the preview of Codeforces; its answers are in the comments of the tests. */
const SENT = {
  everyFeature:
    'First line\nsecond line, one Enter before it.\n\n**bold** _italic_ *star italic* ~~strike~~ `a < b && c > d`\n\n# H1\n### H3\n##### H5\n\n- one\n- two\n    - inner\n\n1. first\n2. second\n\n> quote\n\n[link](https://example.com) https://example.com/a_b_c\n\n![ ](https://example.com/none.png)\n\n[user:lab_member] @lab_member [problem:4A] [contest:4] [standings:4] [submission:1010182] [contest_time:4]\n\nInline $a_i < b_i$, $$$a_i < b_i$$$, $x = 10$, $10$ and $5.\n\n$$$$$$\\sum_{i=1}^{n} a_i^2$$$$$$\n\n~~~~~\n#include <bits/stdc++.h>\nint main() { return 0; } // **not bold** $x$\n~~~~~\n\n| n | time |\n|---|------|\n| 5 | 1 ms |\n\n<spoiler summary="Hint &amp; more">\nInside **bold** and $n^2$\n\n~~~~~\nint x;\n~~~~~\n</spoiler>',
  listsWithCode:
    '1. Step one\n\n    ~~~~~\n    for (int i = 0; i < n; i++)\n    ~~~~~\n\n2. Step two\n    - `x`\n        - deeper\n\n```cpp\nvector<int> a;\n```\n\n~~~~~python\nprint("hi")\n~~~~~\n\n    four spaces\n\nEnd without a new line at the end of a block:\n~~~~~\nint y;',
  otherScripts:
    'Привет, это **проверка**. 你好，`代码`。 مرحبا **بالعالم** 123 abc. שלום $$$x$$$.\n😀 👩‍💻 🇮🇳 é (one sign) é (two signs) ＡＢＣ',
  spaces: 'two spaces at the end  \nnext\r\nwindows line\n\n\n\nfour empty lines\n\ttab\n   ',
};

const PYTHON =
  'n = int(input())\na = list(map(int, input().split()))\ns = 0\nfor i in range(n):\n    if a[i] > 0:\n        s += a[i]\nprint(s)';
const CPP = '// BFS from s\nqueue<int> q;\nq.push(s);\nwhile (!q.empty()) {\n    int u = q.front();\n    q.pop();\n}';

const keys = (text: string): string[] => findProblems(text).map(({ key }) => key);
const problem = (text: string, key: string) => findProblems(text).find((found) => found.key === key);

function fixed(text: string, key: string): string {
  const fix = problem(text, key)?.fix;
  return fix ? applyEdit(text, fix.edit) : 'no fix';
}

describe('findProblems on texts with a known answer', () => {
  it('names mixed formulas, for which the site printed "Unable to parse markup"', () => {
    expect(keys(SENT.everyFeature)).toEqual(['mixed']);
    const after = fixed(SENT.everyFeature, 'mixed');
    expect(keys(after)).toEqual([]);
    expect(after).toContain('Inline $$$a_i < b_i$$$, $$$a_i < b_i$$$, $$$x = 10$$$, $$$10$$$ and $5.');
    expect(after).toContain('// **not bold** $x$');
    expect(after).toContain('Inside **bold** and $$$n^2$$$');
  });

  it('names an open code block, which the site showed as plain text', () => {
    expect(keys(SENT.listsWithCode)).toEqual(['fence']);
    expect(fixed(SENT.listsWithCode, 'fence')).toBe(`${SENT.listsWithCode}\n~~~~~\n`);
  });

  it('names emoji, for which the site refused the text', () => {
    expect(keys(SENT.otherScripts)).toEqual(['emoji']);
    expect(fixed(SENT.otherScripts, 'emoji')).toBe(SENT.otherScripts.replace(/😀|👩‍💻|🇮🇳/gu, ''));
  });

  it('says nothing about spaces and line ends', () => {
    expect(keys(SENT.spaces)).toEqual([]);
  });
});

describe('emoji', () => {
  it('names the first one and its line', () => {
    expect(problem('a\nb\nhi 🙂 there', 'emoji')).toMatchObject({
      from: 7,
      to: 9,
      message: 'Codeforces does not take emoji: "🙂" on line 3.',
      fix: { label: 'Remove it' },
    });
    expect(problem('🙂 a 👍🏽', 'emoji')).toMatchObject({
      message: 'Codeforces does not take emoji: "🙂" on line 1, and 1 more.',
      fix: { label: 'Remove them' },
    });
  });

  it('counts in code too, and for letters outside the first plane', () => {
    expect(fixed('~~~\ns = "🙂"\n~~~', 'emoji')).toBe('~~~\ns = ""\n~~~');
    expect(problem('let 𝑥 be', 'emoji')?.message).toBe('Codeforces does not take this character: "𝑥" on line 1.');
  });

  it('leaves characters of the first plane alone', () => {
    expect(keys('Привет 你好 مرحبا ☺ ✓ ≤ é ＡＢＣ')).toEqual([]);
  });
});

describe('formulas', () => {
  it.each([
    ['only single signs', 'Let $n$ be $k$-th, $$x$$ and $ y $.'],
    ['only three signs', 'Let $$$n$$$ and $$$$$$x$$$$$$'],
    ['two formulas that touch', '$$$a$$$$$$b$$$'],
    ['one amount of money', 'It costs $5.'],
    ['money next to three signs', '$5 and $10 for $$$n$$$'],
    ['money behind the last formula', '$n$ costs $5'],
    ['signs in code', '`$a` and $n$\n~~~\n$b\n$$$\n~~~'],
    ['a formula that has no words yet', 'a $$$$$$ b'],
  ])('has no problem with %s', (_, text) => {
    expect(keys(text)).toEqual([]);
  });

  it('makes one kind of signs everywhere', () => {
    expect(fixed('$a$ and $$$b$$$ and $$c$$ for $5', 'mixed')).toBe('$$$a$$$ and $$$b$$$ and $$$$$$c$$$$$$ for $5');
    expect(keys('$$$b$$$ then $x = 10$')).toEqual(['mixed']);
  });

  it('closes a formula at the end of its line', () => {
    expect(problem('a\nb $$$x + 1\nc', 'formula')).toMatchObject({
      from: 4,
      to: 7,
      message: 'The formula on line 2 has no end.',
    });
    expect(fixed('a\nb $$$x + 1\nc', 'formula')).toBe('a\nb $$$x + 1$$$\nc');
    expect(keys('$$$x\n\n$$$y$$$')).toEqual(['formula']);
  });

  it('names a sign without a partner that breaks a formula after it', () => {
    expect(problem('It costs $5.\n\nLet $n$ be', 'lone')).toMatchObject({ from: 9, to: 10 });
    expect(problem('It costs $5.\n\nLet $n$ be', 'lone')?.fix).toBeUndefined();
    expect(keys('$a$ for $5 and $b$')).toEqual(['lone']);
  });

  it('names two amounts of money', () => {
    expect(problem('$5 and $10', 'money')).toMatchObject({ from: 0, to: 8 });
    expect(problem('$5 and $10', 'money')?.fix).toBeUndefined();
    expect(keys('5$ and 10$')).toEqual(['money']);
    expect(keys('$5\n\nand $10, $n$')).toEqual(['money']);
  });
});

describe('open blocks', () => {
  it('closes a code block with its own marks at its own indent', () => {
    expect(fixed('- a\n\n    ```cpp\n    x;', 'fence')).toBe('- a\n\n    ```cpp\n    x;\n    ```\n');
    expect(problem('a\n~~~~~\n$x', 'fence')).toMatchObject({ from: 2, to: 7 });
  });

  it('says mildly that a spoiler is open', () => {
    const text = 'a\n<spoiler summary="b">\nc';
    expect(problem(text, 'spoiler')?.message).toBe(
      'Codeforces will close the spoiler of line 2 at the end of the text.',
    );
    expect(fixed(text, 'spoiler')).toBe(`${text}\n</spoiler>\n`);
    expect(keys('<spoiler summary="a"><spoiler>b</spoiler></spoiler>')).toEqual([]);
    expect(keys('`<spoiler>` is a tag')).toEqual([]);
  });
});

describe('speed', () => {
  const SIZE = 64 * 1024;
  const MOST_MS = 100;
  const timeOf = (read: (text: string) => unknown, part: string): TimeByLength =>
    timeByLength(SIZE, (length) => {
      const text = part.repeat(Math.ceil(length / part.length)).slice(0, length);
      return () => read(text);
    });
  it.each([
    '$',
    '$ ',
    '$a ',
    '$$$ $$$$ ',
    '$$$\n\n',
    '$$$a$b ',
    '`',
    '` ',
    '`\n',
    '```\n',
    '~~~ ',
    '<spoiler>',
    '<spoiler ',
    '<spoiler>\n$`',
    ' ',
    '\n',
    '\n ',
    '🙂',
    'a',
  ])('reads 64 KB of %j in time that follows the length', (part) => {
    const { growth, ms } = timeOf(findProblems, part);
    expect(growth).toBeLessThan(MOST_GROWTH);
    expect(ms).toBeLessThan(MOST_MS);
  });

  it.each(['a', 'ab ', '; ', 'a,', 'a[', '\n'])(
    'looks for code in 64 KB of %j in time that follows the length',
    (part) => {
      const { growth, ms } = timeOf(findCode, part);
      expect(growth).toBeLessThan(MOST_GROWTH);
      expect(ms).toBeLessThan(MOST_MS);
    },
  );
});

describe('bare code', () => {
  it.each([
    ['Python', PYTHON],
    ['C++', CPP],
  ])('finds the whole %s program between two sentences', (_, code) => {
    const text = `why wrong answer on this test\n\n${code}\n\nThank you for your help!`;
    const found = findCode(text);
    expect(text.slice(found?.from, found?.to)).toBe(code);
    expect(found?.lines).toBeGreaterThanOrEqual(3);
    expect(looksLikeCode(code)).toBe(true);
    expect(findCode(`why\n\n~~~~~\n${code}\n~~~~~\n`)).toBeNull();
    expect(looksLikeCode(`~~~~~\n${code}\n~~~~~`)).toBe(false);
  });

  it('finds none in sentences and lists', () => {
    const text = 'I think the second loop is wrong.\n\n- one thing\n- $$$a_i = 5$$$\n\n> x = 5 is the answer';
    expect(findCode(text)).toBeNull();
    expect(looksLikeCode(text)).toBe(false);
    expect(looksLikeCode('int x;')).toBe(false);
  });
});

describe('looksRussian', () => {
  it('counts letters outside of code', () => {
    expect(looksRussian(`Почему здесь неверный ответ?\n~~~~~\n${CPP}\n~~~~~`)).toBe(true);
    expect(looksRussian('Привет')).toBe(false);
    expect(looksRussian('The word "неправильный ответ" means that the answer is wrong')).toBe(false);
  });
});

it('counts lines from 1', () => {
  expect([0, 1, 2, 3, 4].map((at) => lineOf('a\n\nb', at))).toEqual([1, 1, 2, 3, 3]);
});
