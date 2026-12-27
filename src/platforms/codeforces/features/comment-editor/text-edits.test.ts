import { describe, expect, it } from 'vitest';

import type { TextEdit, TextState } from './text-edits';
import * as edits from './text-edits';

/** Reads `[` and `]` as the selection, or `|` as the caret. */
function state(drawn: string): TextState {
  const caret = drawn.indexOf('|');
  if (caret !== -1) return { text: drawn.replace('|', ''), start: caret, end: caret };
  const start = drawn.indexOf('[');
  const end = drawn.indexOf(']') - 1;
  return { text: drawn.replace('[', '').replace(']', ''), start, end };
}

/** Draws the text after an edit with its selection. */
function drawn(before: TextState, edit: TextEdit | null, at = edit?.select): string {
  if (!edit || !at) return 'null';
  const text = edits.applyEdit(before.text, edit);
  const [start, end] = at;
  return start === end
    ? `${text.slice(0, start)}|${text.slice(start)}`
    : `${text.slice(0, start)}[${text.slice(start, end)}]${text.slice(end)}`;
}

type Tool = (before: TextState) => TextEdit | null;
const press = (tool: Tool, before: string): string => drawn(state(before), tool(state(before)));
const next = (tool: Tool, before: string): string =>
  drawn(state(before), tool(state(before)), tool(state(before))?.next);

describe('marks around words', () => {
  it.each<[string, Tool, string, string]>([
    ['bold', edits.bold, '[ab]', '**[ab]**'],
    ['bold again, words selected', edits.bold, '**[ab]**', '[ab]'],
    ['bold again, marks selected', edits.bold, '[**ab**]', '[ab]'],
    ['empty bold', edits.bold, '|', '**|**'],
    ['empty bold again', edits.bold, '**|**', '|'],
    ['bold keeps a space outside', edits.bold, 'a [word ]b', 'a **[word]** b'],
    ['bold on two lines', edits.bold, '[aa\nbb]', '[**aa**\n**bb**]'],
    ['bold on two lines again', edits.bold, '[**aa**\n**bb**]', '[aa\nbb]'],
    ['bold keeps list marks outside', edits.bold, '[- aa\n\n2. bb]', '[- **aa**\n\n2. **bb**]'],
    ['bold on one list item', edits.bold, '[- aa]', '- **[aa]**'],
    ['italic', edits.italic, '[ab]', '_[ab]_'],
    ['italic again', edits.italic, '_[ab]_', '[ab]'],
    ['code in a line', edits.codeInLine, '[x]', '`[x]`'],
    ['code in a line again', edits.codeInLine, '`[x]`', '[x]'],
    ['code on two lines is a block', edits.codeInLine, '[x\ny]', '~~~~~\n[x\ny]\n~~~~~\n'],
  ])('%s', (_, tool, before, after) => {
    expect(press(tool, before)).toBe(after);
  });

  it('gives the place behind the marks for Tab', () => {
    expect(next(edits.bold, 'a | b')).toBe('a ****| b');
    expect(next(edits.italic, '[ab] c')).toBe('_ab_| c');
  });
});

describe('formulas', () => {
  it.each<[string, Tool, string, string]>([
    ['in the text', edits.formula, '[x]', '$$$[x]$$$'],
    ['in the text again', edits.formula, '$$$[x]$$$', '[x]'],
    ['with its marks selected', edits.formula, '[$$$x$$$]', '[x]'],
    ['empty', edits.formula, 'a |', 'a $$$|$$$'],
    ['empty again', edits.formula, 'a $$$|$$$', 'a |'],
    ['line by line', edits.formula, '[- a\n- b]', '[- $$$a$$$\n- $$$b$$$]'],
    ['between two formulas', edits.formula, '$$$a$$$|$$$b$$$', '$$$a$$$$$$|$$$$$$b$$$'],
    ['in a text with single signs', edits.formula, '$n$ and [x]', '$n$ and $[x]$'],
    ['single signs again', edits.formula, '$n$ and $[x]$', '$n$ and [x]'],
    ['in a text with both kinds', edits.formula, '$n$ $$$m$$$ [x]', '$n$ $$$m$$$ $$$[x]$$$'],
    ['money is no formula', edits.formula, '$5 and $10 [x]', '$5 and $10 $$$[x]$$$'],
    ['signs in code are no formula', edits.formula, '`$n$` [x]', '`$n$` $$$[x]$$$'],
    ['from its own line into the text', edits.formula, '$$$$$$[x]$$$$$$', '$$$[x]$$$'],
    ['on its own line', edits.formulaOnOwnLine, '[x]', '$$$$$$[x]$$$$$$\n'],
    ['on its own line again', edits.formulaOnOwnLine, '$$$$$$[x]$$$$$$', '[x]'],
    ['on its own line in a sentence', edits.formulaOnOwnLine, 'So |', 'So \n\n$$$$$$[x]$$$$$$\n'],
    ['on its own line, single signs', edits.formulaOnOwnLine, '$n$\n[y]', '$n$\n$$[y]$$\n'],
    ['from the text to its own line', edits.formulaOnOwnLine, '$$$[x]$$$', '$$$$$$[x]$$$$$$\n'],
  ])('%s', (_, tool, before, after) => {
    expect(press(tool, before)).toBe(after);
  });

  it('gives the next line for Tab', () => {
    expect(next(edits.formulaOnOwnLine, '[x]')).toBe('$$$$$$x$$$$$$\n|');
    expect(next(edits.formulaOnOwnLine, '[x]\nb')).toBe('$$$$$$x$$$$$$\n|b');
  });
});

describe('lists', () => {
  it.each<[string, Tool, string, string]>([
    ['bullets', edits.bulletList, '[a\nb]', '- a\n- b|'],
    ['bullets again', edits.bulletList, '[- a\n- b]', 'a\nb|'],
    ['bullets on an empty line', edits.bulletList, '|', '- |'],
    ['bullets behind an empty first line', edits.bulletList, '\n|', '\n- |'],
    ['the caret stays at its letter', edits.bulletList, 'a|b', '- a|b'],
    ['numbers count', edits.numberList, '[a\n\nb\nc]', '1. a\n\n2. b\n3. c|'],
    ['numbers again', edits.numberList, '[1. a\n2. b]', 'a\nb|'],
    ['numbers in place of bullets', edits.numberList, '[- a\n- b]', '1. a\n2. b|'],
    ['a line end at the end of the selection', edits.bulletList, '[a\n]b', '- a|\nb'],
  ])('%s', (_, tool, before, after) => {
    expect(press(tool, before)).toBe(after);
  });
});

describe('Enter', () => {
  it.each([
    ['goes on with bullets', '- a|', '- a\n- |'],
    ['goes on with numbers', '  9. a|', '  9. a\n  10. |'],
    ['ends a list on an empty item', '- a\n- |', '- a\n|'],
    ['splits an item', '- a|b', '- a\n- |b'],
    ['is left alone before the words of an item', '- |ab', 'null'],
    ['is left alone in a sentence', 'abc|', 'null'],
    ['is left alone on a selection', '- [a]', 'null'],
    ['keeps the indent in code', '~~~~~\n  a;|\n~~~~~', '~~~~~\n  a;\n  |\n~~~~~'],
    ['goes one step in after a brace', '~~~~~\nif (a) {|\n~~~~~', '~~~~~\nif (a) {\n    |\n~~~~~'],
    ['has no list in code', '~~~~~\n- a|\n~~~~~', 'null'],
  ])('%s', (_, before, after) => {
    expect(press(edits.continueLine, before)).toBe(after);
  });

  it('with Shift starts a paragraph', () => {
    expect(press(edits.newParagraph, 'a|b')).toBe('a\n\n|b');
  });
});

describe('code blocks', () => {
  it.each<[string, Tool, string, string]>([
    ['one line', edits.codeBlock, '[x]', '~~~~~\n[x]\n~~~~~\n'],
    ['nothing selected', edits.codeBlock, '|', '~~~~~\n[Your code here]\n~~~~~\n'],
    ['the first line keeps its spaces', edits.codeBlock, 'a\n\n    [x\n    y]', 'a\n\n~~~~~\n[    x\n    y]\n~~~~~\n'],
    ['inside a sentence', edits.codeBlock, 'a [x] b', 'a \n\n~~~~~\n[x]\n~~~~~\n\n b'],
    ['off again', edits.codeBlock, 'a\n~~~~~\nx|\ny\n~~~~~\nb', 'a\n[x\ny]\nb'],
    ['off with a language name', edits.codeBlock, '```cpp\nx|\n```', '[x]'],
    ['tildes in the code', edits.codeBlock, '[a\n~~~~~\nb]', '~~~~~~\n[a\n~~~~~\nb]\n~~~~~~\n'],
  ])('%s', (_, tool, before, after) => {
    expect(press(tool, before)).toBe(after);
  });

  it('puts exactly one piece of a text in a block, with the caret behind it', () => {
    const code = 'n = 1\nprint(n)';
    const pasted = { text: `why\n\n${code}`, start: 0, end: 0 };
    expect(drawn(pasted, edits.boxCode(pasted.text, 5, pasted.text.length))).toBe(`why\n\n~~~~~\n${code}\n~~~~~\n|`);
    const middle = { text: `why\n\n${code}\n\nThank you!`, start: 0, end: 0 };
    expect(drawn(middle, edits.boxCode(middle.text, 5, 5 + code.length))).toBe(
      `why\n\n~~~~~\n${code}\n~~~~~\n|\nThank you!`,
    );
  });

  it.each([
    ['caret', false, 'a|b', 'a    |b'],
    ['lines', false, '[a\n\nb]', '[    a\n\n    b]'],
    ['back', true, '      a|', '  a|'],
    ['back with a tab', true, '[\ta\n  b]', '[a\nb]'],
    ['nothing to take away', true, 'a|', 'null'],
  ])('indents: %s', (_, back, before, after) => {
    expect(press((at) => edits.indentCode(at, back), before)).toBe(after);
  });

  it('finds the block around a place', () => {
    const text = 'a\n    ~~~\n    x\n    ~~~\nb\n```cpp\ny';
    expect(edits.fenceAt(text, 0)).toBeNull();
    expect(edits.fenceAt(text, text.indexOf('x'))).toMatchObject({ from: 2, closed: true, lead: '    ' });
    expect(edits.fenceAt(text, text.indexOf('b'))).toBeNull();
    expect(edits.fenceAt(text, text.length)).toMatchObject({ marks: '```', closed: false });
  });

  it('is not closed by other or shorter marks', () => {
    expect(edits.codeFences('~~~~~\n```\n~~~\n~~~~~ x\n~~~~~')).toHaveLength(1);
    expect(edits.codeFences('```a``` is code in a line')).toHaveLength(0);
  });
});

describe('blocks and tags', () => {
  it('keeps the selected text in a spoiler, selects its title and goes on to the text', () => {
    expect(press(edits.spoiler, '[secret]')).toBe('<spoiler summary="[Spoiler]">\nsecret\n</spoiler>\n');
    expect(next(edits.spoiler, '[secret]')).toBe('<spoiler summary="Spoiler">\n[secret]\n</spoiler>\n');
    expect(next(edits.spoiler, 'a|')).toBe('a\n\n<spoiler summary="Spoiler">\n[Hidden text]\n</spoiler>\n');
  });

  it('puts a quote behind the selection and keeps the selection', () => {
    expect(press((at) => edits.quoteText(at, 'one\n\ntwo'), '|')).toBe('> one\n>\n> two\n\n|');
    expect(press((at) => edits.quoteText(at, 'one'), '[mine]')).toBe('mine\n\n> one\n\n|');
  });

  it.each([
    ['[words]', 'words', '[words](https://example.org/a%28b%29)|'],
    ['|', 'a ] b', '[a \\] b](https://example.org/a%28b%29)|'],
    ['|', '', '[https://example.org/a(b)](https://example.org/a%28b%29)|'],
  ])('writes a link in place of %s', (before, words, after) => {
    expect(press((at) => edits.link(at, 'https://example.org/a(b)', words), before)).toBe(after);
  });

  it('leaves an address without words alone where Codeforces links it by itself', () => {
    const plain: Tool = (at) => edits.link(at, 'https://example.org/a', '');
    expect(press(plain, 'see |')).toBe('see https://example.org/a|');
    expect(press(plain, 'see|')).toBe('see[https://example.org/a](https://example.org/a)|');
  });

  it('writes a picture and a tag', () => {
    expect(press((at) => edits.picture(at, 'https://example.org/a(b)', ''), '|')).toBe(
      '![ ](https://example.org/a%28b%29)|',
    );
    expect(press((at) => edits.picture(at, 'https://example.org/a.png', 'a tree'), '[a tree]')).toBe(
      '![a tree](https://example.org/a.png)|',
    );
    expect(press((at) => edits.tag(at, 'user', 'lab_member'), 'hi [lab] !')).toBe('hi [user:lab_member]| !');
  });

  it('replaces a range', () => {
    expect(edits.replaceRange(1, 3, 'xyz')).toEqual({ from: 1, to: 3, insert: 'xyz', select: [4, 4] });
  });
});

describe('a second press', () => {
  it.each<[Tool, string, string]>([
    [edits.bold, 'a **word|** b', 'a **word**| b'],
    [edits.bold, 'a **|** b', 'a | b'],
    [edits.italic, '_word|_', '_word_|'],
    [edits.codeInLine, 'x `y|`', 'x `y`|'],
    [edits.formula, '$$$n|$$$ and', '$$$n$$$| and'],
    [edits.formula, 'so $n|$', 'so $n$|'],
    [edits.bold, '**done** and |**next**', '**done** and **|****next**'],
  ])('steps out of the marks, or takes empty ones away: %# %s', (tool, before, after) => {
    expect(press(tool, before)).toBe(after);
  });
});

describe('a closing brace', () => {
  it.each([
    ['~~~~~\nif {\n        |', '~~~~~\nif {\n    }|'],
    ['~~~~~\n    |\n~~~~~', '~~~~~\n}|\n~~~~~'],
    ['~~~~~\n    x|', 'null'],
    ['~~~~~\n    |x', 'null'],
    ['~~~~~\n|', 'null'],
    ['text\n    |', 'null'],
  ])('goes one step left on an empty line of code: %j', (before, after) => {
    expect(press(edits.closingBrace, before)).toBe(after);
  });
});
