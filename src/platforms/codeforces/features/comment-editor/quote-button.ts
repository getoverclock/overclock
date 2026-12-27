import { el } from '@/core/dom/create-element';

import { editorIcon } from './icons';
import { authorOf } from './native-form';
import { commentSource } from './quote';

interface Picked {
  /** The source of the selected words. */
  readonly source: string;
  readonly place: string;
  readonly handle: string;
  readonly box: DOMRect;
}

const SETTLED_AFTER_MS = 120;
const elementOf = (node: Node): Element | null => (node instanceof Element ? node : node.parentElement);

/** The words selected in one drawn comment; null for a selection anywhere else. */
function pickedInComment(): Picked | null {
  const selection = getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const root = elementOf(range.commonAncestorContainer)?.closest<HTMLElement>('.comment-content');
  const table = root?.closest<HTMLElement>('.comment-table');
  if (!root || !table || root.closest('.previewBody')) return null;
  // Half a formula has no source, so its ends move to the whole formula.
  const formulaAt = (node: Node): Element | null => elementOf(node)?.closest('.MathJax, .MathJax_Display') ?? null;
  const [first, last] = [formulaAt(range.startContainer), formulaAt(range.endContainer)];
  if (first) range.setStartBefore(first);
  if (last)
    range.setEndAfter(last.nextElementSibling?.matches('script[type^="math/tex"]') ? last.nextElementSibling : last);
  const part = document.createElement(elementOf(range.commonAncestorContainer)?.closest('pre') ? 'pre' : 'div');
  part.append(range.cloneContents());
  const source = commentSource(part).trim();
  const author = authorOf(table);
  if (!source || !author) return null;
  const place = `comment-${table.getAttribute('commentId') ?? ''}`;
  return { source, place, handle: author.handle, box: range.getBoundingClientRect() };
}

/**
 * The button under words that a person selects in the thread while an editor is open. It puts them into the text as a
 * quote, with the name of the person when the comment is not the one that is answered.
 */
export function startQuoteButton(
  target: () => { readonly place: string; readonly quote: (source: string) => void } | null,
  signal: AbortSignal,
): void {
  let picked: Picked | null = null;
  let timer = 0;
  const words = el('span', {});
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--sm oc-comment-quote',
      hidden: true,
      onmousedown: (event) => {
        event.preventDefault();
      },
      onclick: () => {
        const editor = target();
        button.hidden = true;
        if (!picked || !editor) return;
        const { source, place, handle } = picked;
        getSelection()?.removeAllRanges();
        editor.quote(place === editor.place ? source : `[user:${handle}]: ${source}`);
      },
    },
    [editorIcon('quote'), words],
  );
  document.body.append(button);
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    button.remove();
  });
  document.addEventListener(
    'selectionchange',
    () => {
      clearTimeout(timer);
      if (!target() && button.hidden) return;
      timer = window.setTimeout(() => {
        const editor = target();
        picked = editor && pickedInComment();
        button.hidden = !picked;
        if (!picked || !editor) return;
        words.textContent = `Quote in your ${editor.place === 'new' ? 'comment' : 'reply'}`;
        const { left, bottom } = picked.box;
        button.style.left = `${String(Math.max(8, Math.min(left, innerWidth - button.offsetWidth - 12)) + scrollX)}px`;
        button.style.top = `${String(bottom + scrollY + 8)}px`;
      }, SETTLED_AFTER_MS);
    },
    { signal },
  );
}
