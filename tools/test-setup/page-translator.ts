import { el } from '@/core/dom/create-element';

/**
 * Does to `root` what the translator of Chrome does: puts `<font><font>words</font></font>` where a text node was, and
 * leaves alone what is marked with `translate="no"` or the class `notranslate`.
 */
export function translatePage(root: Element): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Node[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  for (const text of texts) {
    if (!text.textContent?.trim() || text.parentElement?.closest('[translate="no"], .notranslate')) continue;
    (text as ChildNode).replaceWith(el('font', null, el('font', null, `translated ${text.textContent}`)));
  }
}
