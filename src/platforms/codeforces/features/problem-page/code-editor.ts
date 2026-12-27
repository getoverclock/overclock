import { el } from '@/core/dom/create-element';
import { shortcutKey, shortcutLabel } from '@/core/dom/keyboard';
import { INDENT, indentAtCaret, isComposingText, runEditCommand } from '@/core/dom/text-area-editing';
import { keepUntranslated } from '@/core/dom/untranslated';

import { createCodeLayer, LARGEST_TEXT_HEIGHT } from './code-layer';
import { codeLineHeight, USUAL_CODE_TEXT_SIZE } from './code-text-size';

/** The padding of the text area over and under the code, in px. */
const PADDING = 24;

/** What the editor's shortcuts do outside the editor. */
export interface CodeEditorActions {
  /** Esc: the editor has already given up focus. */
  readonly onEscape: () => void;
  /** Ctrl or Cmd + Enter, from the person's own keyboard. */
  readonly onSubmit: () => void;
  /** Ctrl or Cmd + ', from the person's own keyboard. */
  readonly onRunSamples: () => void;
}

/** A textarea with a line number gutter, auto indent and Tab indenting. */
export interface CodeEditor {
  readonly textarea: HTMLTextAreaElement;
  readonly gutter: HTMLElement;
  /** The line numbers and the text area side by side. */
  readonly root: HTMLElement;
  /** Redraws the line numbers and the code colors, and fits the height to the code. */
  updateGutter(): void;
  /** Colors the code by the rules of a Codeforces compiler name. */
  setLanguage(compiler: string): void;
  setColors(enabled: boolean): void;
  /** Draws the code and its line numbers in `size` px. The line of the caret stays where it is on screen. */
  readonly setTextSize: (size: number) => void;
}

/** Creates the solution editor for the problem with key `problemKey`. */
export function createCodeEditor(problemKey: string, actions: CodeEditorActions): CodeEditor {
  const textarea = el('textarea', {
    class: 'oc-editor__text',
    'data-oc-works-alone': 'code-box',
    spellcheck: 'false',
    placeholder: `Paste or write your solution here.\n${shortcutLabel('Mod-Enter')} submits. Esc leaves the editor.`,
    autocomplete: 'off',
    autocapitalize: 'off',
    'aria-label': `Solution for ${problemKey}`,
  });
  const gutter = el('div', { class: 'oc-editor__gutter', 'aria-hidden': 'true' });
  const root = keepUntranslated(el('div', { class: 'oc-editor-card__body oc-editor' }, [gutter, textarea]));
  let textSize = USUAL_CODE_TEXT_SIZE;
  let lineHeight = codeLineHeight(textSize);

  const layer = createCodeLayer(textarea);

  const updateGutter = (): void => {
    const lines = textarea.value.split('\n');
    const lineCount = textarea.value ? lines.length : textarea.placeholder.split('\n').length;
    if (gutter.childElementCount !== lineCount) {
      gutter.replaceChildren(...Array.from({ length: lineCount }, (_, i) => el('span', {}, i + 1)));
      gutter.style.setProperty('--oc-editor-digits', String(String(lineCount).length));
    }
    gutter.scrollTop = textarea.scrollTop;
    // The gutter ends at the same height (problem-page.css). A taller one could not scroll as far as the code.
    const height = Math.min(LARGEST_TEXT_HEIGHT, Math.max(10, lineCount + 1) * lineHeight);
    textarea.style.height = `${height + PADDING}px`;
    layer.draw(lines);
  };

  const setTextSize = (size: number): void => {
    if (size === textSize) return;
    // In Zen the box around the text area scrolls too.
    const scrolled = (): number => textarea.scrollTop + root.scrollTop;
    const caretLine = textarea.value.slice(0, textarea.selectionStart).split('\n').length - 1;
    const caretTop = caretLine * lineHeight - scrolled();
    const isCaretInView = caretTop > -lineHeight && caretTop < root.clientHeight - PADDING;
    const line = isCaretInView ? caretLine : Math.floor(scrolled() / lineHeight);
    const top = line * lineHeight - scrolled();
    const left = (textarea.scrollLeft * size) / textSize;

    textSize = size;
    lineHeight = codeLineHeight(size);
    root.style.setProperty('--oc-editor-text-size', `${size}px`);
    root.style.setProperty('--oc-editor-line-height', `${lineHeight}px`);
    layer.setLineHeight(lineHeight);
    updateGutter();

    const lowestTop = Math.max(0, root.clientHeight - PADDING - lineHeight);
    const moveBy = (): number => line * lineHeight - scrolled() - Math.min(top, lowestTop);
    textarea.scrollTop += moveBy();
    root.scrollTop += moveBy();
    textarea.scrollLeft = left;
    gutter.scrollTop = textarea.scrollTop;
  };

  textarea.addEventListener('input', updateGutter);
  textarea.addEventListener('scroll', () => {
    gutter.scrollTop = textarea.scrollTop;
  });
  textarea.addEventListener('keydown', (event) => {
    if (isComposingText(event)) return;
    const modifier = event.ctrlKey || event.metaKey;
    if (event.key === 'Escape') {
      event.preventDefault();
      textarea.blur();
      actions.onEscape();
      return;
    }
    if (modifier && event.key === 'Enter') {
      event.preventDefault();
      if (event.isTrusted) actions.onSubmit();
      return;
    }
    if (modifier && shortcutKey(event) === "'") {
      event.preventDefault();
      if (event.isTrusted) actions.onRunSamples();
      return;
    }
    const { selectionStart: start, selectionEnd: end, value } = textarea;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    if (event.key === 'Tab' && !modifier && !event.altKey) {
      event.preventDefault();
      indentAtCaret(textarea, event.shiftKey);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !modifier && !event.altKey) {
      const before = value.slice(lineStart, start);
      const indent = /^[ \t]*/.exec(before)?.[0] ?? '';
      const opensBlock = /[{([:]\s*$/.test(before);
      const lineEnd = value.indexOf('\n', end);
      const closesNext = /^\s*[}\])]/.test(value.slice(end, lineEnd < 0 ? undefined : lineEnd));
      event.preventDefault();
      if (opensBlock && closesNext) {
        runEditCommand('insertText', '\n' + indent + INDENT + '\n' + indent);
        const caret = textarea.selectionStart - indent.length - 1;
        textarea.setSelectionRange(caret, caret);
      } else runEditCommand('insertText', '\n' + indent + (opensBlock ? INDENT : ''));
      return;
    }
    if (event.key === '}' && !modifier && start === end && /^ {4,}$/.test(value.slice(lineStart, start))) {
      event.preventDefault();
      textarea.setSelectionRange(start - 4, start);
      runEditCommand('insertText', '}');
    }
  });

  return {
    textarea,
    gutter,
    root,
    updateGutter,
    setLanguage: layer.setLanguage,
    setColors: layer.setEnabled,
    setTextSize,
  };
}
