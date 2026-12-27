import { fakeEditCommands } from '@@/tools/test-setup/native-edit-commands';

import { indentAtCaret, replaceAllText } from './text-area-editing';

let undo: () => void;

/** A focused textarea; `|` in `text` marks the ends of the selection. */
function field(text: string): HTMLTextAreaElement {
  const textarea = document.createElement('textarea');
  document.body.replaceChildren(textarea);
  const start = text.indexOf('|');
  const end = text.lastIndexOf('|');
  textarea.value = text.replaceAll('|', '');
  textarea.focus();
  textarea.setSelectionRange(start, end > start ? end - 1 : start);
  return textarea;
}

function shown({ value, selectionStart: start, selectionEnd: end }: HTMLTextAreaElement): string {
  return start === end
    ? `${value.slice(0, start)}|${value.slice(start)}`
    : `${value.slice(0, start)}|${value.slice(start, end)}|${value.slice(end)}`;
}

beforeEach(() => {
  undo = fakeEditCommands();
});

describe('Tab and Shift Tab', () => {
  it.each([
    ['at the caret', 'a|b', 'a    |b'],
    ['over a part of one line', 'a|b|c', 'a    |c'],
    ['over one whole line', '|ab|\nc', '|    ab|\nc'],
    ['over lines, from their middle', 'a\nb|b\ncc|\nd', 'a\n    b|b\n    cc|\nd'],
    ['over lines, without the line the selection only touches', '|a\nb\n|c', '|    a\n    b\n|c'],
    ['over lines, leaving empty ones empty', '|a\n\nb|', '|    a\n\n    b|'],
  ])('indents %s', (_name, before, after) => {
    const textarea = field(before);
    indentAtCaret(textarea, false);
    expect(shown(textarea)).toBe(after);
    undo();
    expect(textarea.value).toBe(before.replaceAll('|', ''));
  });

  it.each([
    ['the line of the caret', '    a|b', 'a|b'],
    ['a caret inside the indent', '  |  ab', '|ab'],
    ['every selected line by one step', '      a|\n\tb\n  c\nd|', '  a|\nb\nc\nd|'],
    ['a first line that is empty', '|\n    a|', '|\na|'],
  ])('takes one indent from %s', (_name, before, after) => {
    const textarea = field(before);
    indentAtCaret(textarea, true);
    expect(shown(textarea)).toBe(after);
    undo();
    expect(textarea.value).toBe(before.replaceAll('|', ''));
  });

  it('makes no undo step when no line has an indent', () => {
    indentAtCaret(field('|a\nb|'), true);
    expect(undo).toThrow('Nothing to undo');
  });
});

describe('replaceAllText', () => {
  it('replaces the text in one step that undo takes back', () => {
    const textarea = field('old|');
    replaceAllText(textarea, 'new\r\ncode');
    expect(textarea.value).toBe('new\ncode');
    undo();
    expect(textarea.value).toBe('old');
  });

  it('keeps code that looks like markup as it is', () => {
    const textarea = field('old|');
    const code = '\n  #include <iostream>\n\tif (a && b) x = "&lt;" + \'<b>\';\n\n';
    replaceAllText(textarea, code);
    expect(textarea.value).toBe(code);
    undo();
    expect(textarea.value).toBe('old');
  });

  it('still replaces the text, and says so, where the textarea cannot take the focus', () => {
    const textarea = field('old|');
    textarea.blur();
    textarea.focus = () => undefined;
    const onInput = vi.fn();
    textarea.addEventListener('input', onInput);
    replaceAllText(textarea, 'new');
    expect(textarea.value).toBe('new');
    expect(onInput).toHaveBeenCalledOnce();
  });
});
