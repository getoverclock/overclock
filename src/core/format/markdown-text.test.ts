import { describe, expect, it } from 'vitest';

import { MOST_GROWTH, type TimeByLength, timeByLength } from '@@/tools/test-setup/time-growth';

import { isBlankNote, markdownToPlainText, texToPlainText } from './markdown-text';

describe('markdownToPlainText', () => {
  it('drops block syntax: headings, quotes, bullets, task boxes and rules', () => {
    expect(markdownToPlainText('# Idea #\n> use **two pointers**\n- [x] sort first\n1. then scan\n---')).toBe(
      'Idea\nuse two pointers\nsort first\nthen scan\n',
    );
  });

  it('keeps code exactly and drops only the fences', () => {
    expect(markdownToPlainText('Call `a*b*c` here\n```cpp\nint x = a*b*c;\n```')).toBe(
      'Call a*b*c here\nint x = a*b*c;',
    );
  });

  it('keeps link text and leaves snake_case names alone', () => {
    expect(markdownToPlainText('See [editorial](https://codeforces.com/blog/1) for dp_i_j and _hint_')).toBe(
      'See editorial for dp_i_j and hint',
    );
  });

  it('leaves a lone asterisk used for multiplication', () => {
    expect(markdownToPlainText('n * m * k is ~~slow~~ ==fine==')).toBe('n * m * k is slow fine');
  });

  it('drops colour spans and keeps their text', () => {
    expect(markdownToPlainText('the <span style="color: orange">key</span> step')).toBe('the key step');
  });
});

describe('note colour and maths', () => {
  it('drops [text]{.colour} marks and keeps the text', () => {
    expect(markdownToPlainText('the [key **step**]{.red} and a[i]')).toBe('the key step and a[i]');
  });

  it('reads $…$ maths as text, and leaves prices alone', () => {
    expect(markdownToPlainText('total $O(n \\log n)$, $a_i \\le 10^9$')).toBe('total O(n log n), aᵢ ≤ 10⁹');
    expect(markdownToPlainText('costs $5 and $10')).toBe('costs $5 and $10');
  });

  it('writes TeX groups it cannot raise as ^( ) and _( )', () => {
    expect(texToPlainText('\\sum_{i=1}^{n} x_{best}')).toBe('∑ᵢ₌₁ⁿ x_(best)');
    expect(texToPlainText('\\frac{n(n+1)}{2}')).toBe('(n(n+1))/2');
    expect(texToPlainText('\\lfloor \\frac{a}{b} \\rfloor \\cdot \\text{cnt}')).toBe('⌊ a/b ⌋ ⋅ cnt');
  });
});

describe('a line that never closes its marks', () => {
  const LENGTH = 128_000;
  const MOST_MS = 1000;
  const HOSTILE = [
    '__x ',
    '**x ',
    '~~x ',
    '==x ',
    '*x ',
    '_x ',
    '[',
    '![a](',
    '[a]{.red',
    '<https://a',
    '<span ',
    '`a ``a ',
    '\\$',
    '$a ',
    '$5 ',
    ' ',
    ' #',
    '- ',
    '> ',
    '\\',
  ];

  // The time grows with the square of the length when a pass looks for a close from every opening mark: 1.6 to 4.5 s
  // for the worst of these before the passes were linear, against a few milliseconds now.
  it.each(HOSTILE)('takes time that follows its length: %j', (mark) => {
    const timeOf = (read: (text: string) => unknown, textOf: (marks: string) => string): TimeByLength =>
      timeByLength(LENGTH, (length) => {
        const text = textOf(mark.repeat(length / mark.length));
        return () => read(text);
      });
    const times = [
      timeOf(markdownToPlainText, (marks) => `$x${marks}y`),
      timeOf(markdownToPlainText, (marks) => `${marks}y`),
      timeOf(isBlankNote, (marks) => marks),
    ];
    for (const { growth } of times) expect(growth).toBeLessThan(MOST_GROWTH);
    expect(times.reduce((sum, { ms }) => sum + ms, 0)).toBeLessThan(MOST_MS);
  });

  it.each(['{', '^', '\\frac', '^{', '\\text{'])('reads TeX with %j nested deeper than any formula', (group) => {
    const textOf = (length: number): string => `$${group.repeat(length / group.length)}x$`;
    expect(markdownToPlainText(textOf(LENGTH))).toContain('x');
    const { growth, ms } = timeByLength(LENGTH, (length) => {
      const text = textOf(length);
      return () => markdownToPlainText(text);
    });
    expect(growth).toBeLessThan(MOST_GROWTH);
    expect(ms).toBeLessThan(MOST_MS);
  });

  it('still drops the marks that close after ones that do not', () => {
    expect(markdownToPlainText('**a __b__ [c [d](e) `f ``g`` ~~h ==i==')).toBe('**a b c [d `f g ~~h i');
  });
});

describe('isBlankNote', () => {
  it('counts a note of only list, heading, quote or task marks as blank', () => {
    expect(isBlankNote('- ')).toBe(true);
    expect(isBlankNote('  \n# \n> \n- [ ] \n1. ')).toBe(true);
    expect(isBlankNote('- a')).toBe(false);
    expect(isBlankNote('```\nx\n```')).toBe(false);
  });
});
