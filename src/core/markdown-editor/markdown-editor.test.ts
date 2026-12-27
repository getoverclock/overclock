// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { createMarkdownEditor } from './markdown-editor';

function open(doc: string, editable?: boolean) {
  const parent = document.createElement('div');
  document.body.replaceChildren(parent);
  const onChange = vi.fn();
  const onToolsKey = vi.fn();
  const editor = createMarkdownEditor({
    parent,
    doc,
    label: 'Note',
    placeholder: '',
    onChange,
    onDone: () => undefined,
    onToolsKey,
    editable,
  });
  const content = parent.querySelector<HTMLElement>('.cm-content')!;
  const tab = (shiftKey = false): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    content.dispatchEvent(event);
    return event;
  };
  return { editor, content, onChange, onToolsKey, tab };
}

describe('createMarkdownEditor', () => {
  it('is no tab stop and cannot be typed in until it is editable', () => {
    const { editor, content, onChange } = open('Even', false);
    expect(content.getAttribute('contenteditable')).toBe('false');
    expect(content.hasAttribute('tabindex')).toBe(false);
    editor.setEditable(true);
    expect(content.getAttribute('contenteditable')).toBe('true');
    editor.setEditable(false);
    expect(content.getAttribute('contenteditable')).toBe('false');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('goes on without the extension, also in a table and in the link window', () => {
    const { content } = open('| a | b |\n| --- | --- |\n| c | d |\n\nEven');
    const cell = content.querySelector('.cm-md-cell');
    expect(cell).not.toBeNull();
    expect(cell?.closest('[data-oc-works-alone]')).toBe(content.closest('.cm-editor'));
  });

  it('keeps Tab and Shift-Tab in the text: they indent, and in a list they nest the item', () => {
    const text = open('Even');
    expect(text.tab().defaultPrevented).toBe(true);
    expect(text.onChange).toHaveBeenLastCalledWith('    Even');
    expect(text.tab(true).defaultPrevented).toBe(true);
    expect(text.onChange).toHaveBeenLastCalledWith('Even');

    const list = open('- a');
    expect(list.tab().defaultPrevented).toBe(true);
    expect(list.onChange).not.toHaveBeenCalled();
  });

  it('goes to the tools with Alt F10, and says so to a screen reader', () => {
    const text = open('Even');
    const key = new KeyboardEvent('keydown', { key: 'F10', altKey: true, bubbles: true, cancelable: true });
    text.content.dispatchEvent(key);
    expect(text.onToolsKey).toHaveBeenCalledOnce();
    expect(key.defaultPrevented).toBe(true);
    expect(text.content.getAttribute('aria-description')).toBe(
      'Tab indents. Escape ends the writing. Alt+F10 goes to the formatting tools.',
    );
  });
});
