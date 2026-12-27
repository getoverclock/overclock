/**
 * Stands in for the browser's editing commands, which happy-dom does not have: an edit of the focused textarea with
 * its input event, and an undo step for each. Returns the undo of the last edit.
 */
export function fakeEditCommands(): () => void {
  const steps: { textarea: HTMLTextAreaElement; value: string }[] = [];
  const undo = (): void => {
    const step = steps.pop();
    if (!step) throw new Error('Nothing to undo');
    step.textarea.value = step.value;
  };
  const execCommand = (command: string, _showUi?: boolean, text = ''): boolean => {
    const textarea = document.activeElement;
    if (!(textarea instanceof HTMLTextAreaElement)) return false;
    if (command === 'undo') {
      undo();
      return true;
    }
    const { selectionStart: start, selectionEnd: end, value } = textarea;
    steps.push({ textarea, value });
    const parsed = new DOMParser().parseFromString(text, 'text/html').body.textContent;
    const inserted = command === 'insertHTML' ? parsed : command === 'insertText' ? text : '';
    textarea.value = value.slice(0, start) + inserted + value.slice(end);
    textarea.setSelectionRange(start + inserted.length, start + inserted.length);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
  return undo;
}
