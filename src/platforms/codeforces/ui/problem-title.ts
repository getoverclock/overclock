/** The title of the problem as Codeforces wrote it, without the tools Overclock places inside the title element. */
export function readProblemTitle(root: ParentNode = document): string {
  const title = root.querySelector('.problem-statement .header .title');
  if (!title) return '';
  return [...title.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? '')
    .join('')
    .trim();
}
