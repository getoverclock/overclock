/**
 * Keeps the translator of the browser away from `node` and everything in it. It swaps text nodes for its own elements,
 * so code would read wrong and what we draw later would go to nodes that left the page. For code, for the text of a
 * person and for exact names. Never for a holder of a statement, which people do translate.
 */
export function keepUntranslated<E extends HTMLElement>(node: E): E {
  node.setAttribute('translate', 'no');
  node.classList.add('notranslate');
  return node;
}
