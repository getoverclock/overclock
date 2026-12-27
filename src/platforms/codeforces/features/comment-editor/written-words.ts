/**
 * Writes `words` into the first text of `node` and removes nothing. Chrome ends the run of letters that one Undo takes
 * back whenever a node leaves the page, so nothing that runs while a person types may use `textContent`.
 */
export function writeWords(node: Element, words: string): void {
  const { firstChild } = node;
  if (!(firstChild instanceof Text)) node.prepend(words);
  else if (firstChild.data !== words) firstChild.data = words;
}
