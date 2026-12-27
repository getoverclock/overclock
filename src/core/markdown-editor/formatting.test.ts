import { EditorSelection, EditorState, type StateCommand } from '@codemirror/state';
import { describe, expect, it } from 'vitest';

import { continueOrEndMarkup, FORMAT_COMMANDS, indentListItem, indentText, setTextColor } from './formatting';
import { noteMarkdown } from './markdown-editor';

/** Runs a command on `doc` where `[` and `]` mark the selection (one `|` marks a caret), and returns the same shape. */
function run(command: StateCommand, marked: string): string {
  const caret = marked.indexOf('|');
  const from = caret >= 0 ? caret : marked.indexOf('[');
  const to = caret >= 0 ? caret : marked.indexOf(']') - 1;
  const doc = marked.replace(/[[\]|]/g, '');
  let state = EditorState.create({
    doc,
    selection: EditorSelection.range(from, to),
    extensions: [noteMarkdown('cpp')],
  });
  command({ state, dispatch: (transaction) => (state = transaction.state) });
  const { from: a, to: b } = state.selection.main;
  const text = state.doc.toString();
  return a === b ? `${text.slice(0, a)}|${text.slice(a)}` : `${text.slice(0, a)}[${text.slice(a, b)}]${text.slice(b)}`;
}

/** Like `run`, with `«` and `»` around the selection, so the text can hold brackets. */
function runRaw(command: StateCommand, marked: string): string {
  const caret = marked.indexOf('|');
  const from = caret >= 0 ? caret : marked.indexOf('«');
  const to = caret >= 0 ? caret : marked.indexOf('»') - 1;
  const doc = marked.replace(/[«»|]/g, '');
  let state = EditorState.create({
    doc,
    selection: EditorSelection.range(from, to),
    extensions: [noteMarkdown('cpp')],
  });
  command({ state, dispatch: (transaction) => (state = transaction.state) });
  const { from: a, to: b } = state.selection.main;
  const text = state.doc.toString();
  return a === b ? `${text.slice(0, a)}|${text.slice(a)}` : `${text.slice(0, a)}«${text.slice(a, b)}»${text.slice(b)}`;
}

describe('inline formatting', () => {
  it('wraps the selection and unwraps it again', () => {
    expect(run(FORMAT_COMMANDS.bold, 'a [b] c')).toBe('a **[b]** c');
    expect(run(FORMAT_COMMANDS.bold, 'a **[b]** c')).toBe('a [b] c');
    expect(run(FORMAT_COMMANDS.bold, 'a [**b**] c')).toBe('a [b] c');
    expect(run(FORMAT_COMMANDS.highlight, '[key step]')).toBe('==[key step]==');
  });

  it('takes the word at the caret, or opens an empty pair', () => {
    expect(run(FORMAT_COMMANDS.code, 'call fo|o now')).toBe('call `fo|o` now');
    expect(run(FORMAT_COMMANDS.italic, 'a | b')).toBe('a *|* b');
  });

  it('keeps marks against the text when the selection has spaces at its edges', () => {
    expect(run(FORMAT_COMMANDS.italic, 'a[ word ]b')).toBe('a *[word]* b');
  });

  it('does not mistake the inside of bold for italic', () => {
    expect(run(FORMAT_COMMANDS.italic, '**[b]**')).toBe('***[b]***');
    expect(run(FORMAT_COMMANDS.italic, '***[b]***')).toBe('**[b]**');
  });
});

describe('line formatting', () => {
  it('toggles lists and switches between kinds', () => {
    expect(run(FORMAT_COMMANDS.bulletList, '[a\nb]')).toBe('- [a\n- b]');
    expect(run(FORMAT_COMMANDS.bulletList, '[- a\n- b]')).toBe('[a\nb]');
    expect(run(FORMAT_COMMANDS.numberedList, '[- a\n- b]')).toBe('[1. a\n2. b]');
    expect(run(FORMAT_COMMANDS.taskList, '- |a')).toBe('- [ ] |a');
    expect(run(FORMAT_COMMANDS.quote, 'a|')).toBe('> a|');
  });

  it('keeps the caret after a prefix started on an empty line', () => {
    expect(run(FORMAT_COMMANDS.bulletList, '|')).toBe('- |');
    expect(run(FORMAT_COMMANDS.numberedList, 'a\n|')).toBe('a\n1. |');
    expect(run(FORMAT_COMMANDS.taskList, '|')).toBe('- [ ] |');
    expect(run(FORMAT_COMMANDS.heading, '|')).toBe('# |');
  });

  it('steps a heading through three levels and back', () => {
    expect(run(FORMAT_COMMANDS.heading, 'T|')).toBe('# T|');
    expect(run(FORMAT_COMMANDS.heading, '## T|')).toBe('### T|');
    expect(run(FORMAT_COMMANDS.heading, '### T|')).toBe('T|');
  });
});

describe('links, code blocks and colour', () => {
  it('fences the selected lines', () => {
    expect(run(FORMAT_COMMANDS.codeBlock, '[int x;]')).toBe('```\n[int x;]\n```');
    expect(run(FORMAT_COMMANDS.codeBlock, '|')).toBe('```\n|\n```');
  });

  it('colours, recolours and clears a span in the short form', () => {
    expect(runRaw(setTextColor('blue'), 'a «b c»')).toBe('a [«b c»]{.blue}');
    expect(runRaw(setTextColor('blueviolet'), 'a «b»')).toBe('a [«b»]{.purple}');
    expect(runRaw(setTextColor('red'), 'a [«b»]{.blue}')).toBe('a [«b»]{.red}');
    expect(runRaw(setTextColor(null), 'a [«b»]{.blue} c')).toBe('a «b» c');
    expect(runRaw(setTextColor('green'), 'a [wo|rd]{.blue}')).toBe('a [wo|rd]{.green}');
    expect(runRaw(setTextColor(null), 'a «[b]{.red}»')).toBe('a «b»');
  });

  it('rewrites a span of the old HTML form when its colour changes', () => {
    expect(runRaw(setTextColor('red'), 'a <span style="color: blue">«b»</span>')).toBe('a [«b»]{.red}');
    expect(runRaw(setTextColor(null), 'a <span style="color: blue">«b»</span>')).toBe('a «b»');
    expect(runRaw(setTextColor('orange'), '«<span style="color: blue">b</span>»')).toBe('[«b»]{.orange}');
  });
});

describe('list keys', () => {
  it('Tab nests an item under the one above, at its text', () => {
    expect(run(indentListItem(1), '- a\n- b|')).toBe('- a\n  - b|');
    expect(run(indentListItem(1), '1. a\n2. b|')).toBe('1. a\n   1. b|');
    expect(run(indentListItem(1), '1. a\n   1. b\n2. c|')).toBe('1. a\n   1. b\n   2. c|');
    expect(runRaw(indentListItem(1), '- [ ] a\n- [ ] b|')).toBe('- [ ] a\n  - [ ] b|');
  });

  it('Tab takes the lines nested under the item along, and leaves a first item alone', () => {
    expect(run(indentListItem(1), '- a\n- b|\n  - c\n- d')).toBe('- a\n  - b|\n    - c\n- d');
    expect(run(indentListItem(1), '- a|')).toBe('- a|');
    expect(indentListItem(1)({ state: EditorState.create({ doc: 'text' }), dispatch: () => undefined })).toBe(false);
  });

  it('Shift-Tab moves an item back out and numbers it after its parent', () => {
    expect(run(indentListItem(-1), '- a\n  - b|')).toBe('- a\n- b|');
    expect(run(indentListItem(-1), '1. a\n   1. b|')).toBe('1. a\n2. b|');
    expect(run(indentListItem(-1), '- a|')).toBe('- a|');
  });

  it('Tab off a list indents at the caret or indents the selected lines, and Shift-Tab takes the indent away', () => {
    expect(run(indentText(1), 'idea|')).toBe('idea    |');
    expect(run(indentText(1), '[a\n\nb]')).toBe('    [a\n\n    b]');
    expect(run(indentText(-1), '    a|')).toBe('a|');
    expect(run(indentText(-1), '[    a\n  b\nc]')).toBe('[a\nb\nc]');
    expect(run(indentText(-1), 'a|')).toBe('a|');
  });

  it('Enter continues a list and a quote, and an empty item or quote line ends it', () => {
    const enter = continueOrEndMarkup;
    expect(run(enter, '- a|')).toBe('- a\n- |');
    expect(run(enter, '1. a|')).toBe('1. a\n2. |');
    expect(runRaw(enter, '- [x] a|')).toBe('- [x] a\n- [ ] |');
    expect(run(enter, '- a\n- |')).toBe('- a\n|');
    expect(run(enter, '> a|')).toBe('> a\n> |');
    expect(run(enter, '> a\n> |')).toBe('> a\n|');
    expect(run(enter, '> > a\n> > |')).toBe('> > a\n> |');
    expect(run(enter, '- a\n  - b\n  - |')).toBe('- a\n  - b\n- |');
  });
});
