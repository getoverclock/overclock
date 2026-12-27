export const INDENT = '    ';

/** Edits the focused textarea through the browser's editing commands, so Ctrl + Z can undo the change. */
export function runEditCommand(command: 'insertText' | 'insertHTML' | 'delete' | 'undo', text?: string): void {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the only API that keeps the native undo stack
  document.execCommand(command, false, text);
}

/**
 * Puts `text` over the selection of the focused textarea, as one step for undo. Chrome's `insertText` works line by
 * line and needs seconds for 60 KB; its `insertHTML` puts the same plain text in a textarea in one piece.
 */
export function insertManyLines(textarea: HTMLTextAreaElement, text: string): void {
  if (!text) {
    runEditCommand('delete');
    return;
  }
  const { selectionStart: start, selectionEnd: end, value } = textarea;
  const wanted = value.slice(0, start) + text + value.slice(end);
  runEditCommand('insertHTML', text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  if (textarea.value === wanted) return;
  if (textarea.value !== value) runEditCommand('undo');
  textarea.setSelectionRange(start, end);
  runEditCommand('insertText', text);
}

/** True while an input method composes text: its Enter, Tab and Esc choose or drop the text and are not for us. */
export function isComposingText(event: KeyboardEvent): boolean {
  // Safari reports the key that ends a composition only by its code.
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- no other field carries it
  return event.isComposing || event.keyCode === 229;
}

/**
 * Replaces the whole text of a textarea in one step that Ctrl + Z takes back. The textarea has the focus afterwards,
 * so it must be visible; a hidden one gets the text without the undo step.
 */
export function replaceAllText(textarea: HTMLTextAreaElement, text: string): void {
  const wanted = text.replace(/\r\n?/g, '\n');
  if (textarea.value === wanted) return;
  textarea.focus({ preventScroll: true });
  if (document.activeElement === textarea) {
    textarea.select();
    insertManyLines(textarea, wanted);
  }
  if (textarea.value === wanted) return;
  textarea.value = wanted;
  textarea.dispatchEvent(new Event('input'));
}

const stripOf = (line: string): number => /^(?: {1,4}|\t)/.exec(line)?.[0].length ?? 0;

/**
 * Tab in a focused textarea: indents every line of a selection that spans lines, or indents at the caret. With
 * `back`, Shift-Tab: takes one indent from each of those lines, or from the caret's line.
 */
export function indentAtCaret(textarea: HTMLTextAreaElement, back: boolean): void {
  const { selectionStart: start, selectionEnd: end, selectionDirection, value } = textarea;
  const blockStart = start ? value.lastIndexOf('\n', start - 1) + 1 : 0;
  // A selection that ends before the first character of a line does not show that line as selected.
  const lastSelected = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const nextBreak = value.indexOf('\n', lastSelected);
  const blockEnd = nextBreak < 0 ? value.length : nextBreak;
  const isWholeLine = start < end && start === blockStart && end === blockEnd;
  if (!back && !isWholeLine && !value.slice(start, end).includes('\n')) {
    runEditCommand('insertText', INDENT);
    return;
  }

  let [newStart, newEnd] = [start, end];
  let lineStart = blockStart;
  const lines = value
    .slice(blockStart, blockEnd)
    .split('\n')
    .map((line) => {
      const strip = back ? stripOf(line) : 0;
      const added = back || !line ? 0 : INDENT.length;
      // An end of the selection inside the removed indent goes to the start of its line.
      const shift = (position: number): number =>
        position <= lineStart ? 0 : added - Math.min(strip, position - lineStart);
      newStart += shift(start);
      newEnd += shift(end);
      lineStart += line.length + 1;
      return added ? INDENT + line : line.slice(strip);
    });
  const block = lines.join('\n');
  if (block === value.slice(blockStart, blockEnd)) return;
  textarea.setSelectionRange(blockStart, blockEnd);
  insertManyLines(textarea, block);
  textarea.setSelectionRange(newStart, newEnd, selectionDirection);
}
