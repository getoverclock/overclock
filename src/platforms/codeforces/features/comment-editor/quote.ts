import { linkMarkdown } from '@/core/markdown-editor/link-text';

const SITE = 'https://codeforces.com/';
/** What MathJax draws next to the source of a formula, the number Overclock writes for one, and controls. */
const NOT_WRITTEN =
  '.MathJax, .MathJax_Preview, .MathJax_Display, .MJX_Assistive_MathML, .MathJax_SVG, .MathJax_SVG_Display, .MathJax_CHTML, .MathJax_Error, .oc-math-number, button, style, script';
const FORMULA = 'script[type^="math/tex"]';
const BLOCK =
  'p, div, center, section, article, details, h1, h2, h3, h4, h5, h6, pre, hr, blockquote, ul, ol, li, table, thead, tbody, tr, script[type*="mode=display"]';
/** HTML that Codeforces takes in a comment and that has no mark of its own. */
const KEPT_HTML = new Set(['sub', 'sup', 'u', 's']);
const LIST_INDENT = '    ';

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

const addressSource = (address: string): string => address.replace(/\(/g, '%28').replace(/\)/g, '%29');

/** A link as text: `[words](address)`, or the address alone when it has no words and Codeforces links it by itself. */
export function linkSource(address: string, words = ''): string {
  const source = linkMarkdown(address, words);
  return source.startsWith('<') ? `[${address}](${addressSource(address)})` : source;
}

/** A picture as text. Codeforces draws none without a description, so an empty one becomes a space. */
export function pictureSource(address: string, description = ''): string {
  const words = oneLine(description).replace(/[\\[\]]/g, '\\$&');
  return `![${words || ' '}](${addressSource(address)})`;
}

/** Each line of a text with the quote mark before it. The two spaces of a line break at the end of a line stay. */
export function asQuote(source: string): string {
  return source
    .split('\n')
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n');
}

/** The full web address of a link or a picture; null for any other scheme. */
function webAddress(raw: string | null): string | null {
  const address = raw?.trim();
  if (!address || address.startsWith('#') || !URL.canParse(address, SITE)) return null;
  const { protocol, href } = new URL(address, SITE);
  if (protocol !== 'https:' && protocol !== 'http:') return null;
  // As the person wrote it: a parsed address gets a slash at its end.
  return /^https?:/i.test(address) ? address : href;
}

/** Changes the text outside of formulas that are not drawn yet. */
const outsideFormulas = (text: string, pattern: RegExp, put: string): string =>
  text
    .split(/(\$\$\$[^$]+\$\$\$)/)
    .map((part, i) => (i % 2 ? part : part.replace(pattern, put)))
    .join('');

/** Puts marks around words, with the spaces at their ends outside. */
function marked(source: string, open: string, close = open): string {
  const words = source.trim();
  if (!words) return source;
  const at = source.indexOf(words);
  return source.slice(0, at) + open + words + close + source.slice(at + words.length);
}

/** Text with its line breaks; a browser draws `<br>` in code as one too. */
function plainText(node: Node): string {
  if (node instanceof Element && node.localName === 'br') return '\n';
  return node.hasChildNodes() ? [...node.childNodes].map(plainText).join('') : (node.textContent ?? '');
}

function codeSource(element: Element): string {
  const code = oneLine(plainText(element));
  if (!code) return '';
  return code.includes('`') ? `\`\` ${code} \`\`` : `\`${code}\``;
}

function anchorSource(element: Element): string {
  const words = element.textContent.trim();
  if (element.matches('.rated-user')) return words && `[user:${words}]`;
  const contest = element.matches('.contest-time') ? element.getAttribute('contestid') : null;
  if (contest) return `[contest_time:${contest}]`;
  const inside = inlineSource(element.childNodes);
  const address = webAddress(element.getAttribute('href'));
  return address && inside.trim() ? linkSource(address, inside) : inside;
}

function inlineElement(element: Element): string {
  if (element.matches(FORMULA)) return `$$$${oneLine(element.textContent)}$$$`;
  if (element.matches(NOT_WRITTEN)) return '';
  const name = element.localName;
  if (name === 'br') return '\n';
  if (name === 'a') return anchorSource(element);
  if (name === 'code' || name === 'tt') return codeSource(element);
  if (name === 'img') {
    const address = webAddress(element.getAttribute('src'));
    return address ? pictureSource(address, element.getAttribute('alt') ?? '') : '';
  }
  const inside = rawInline(element.childNodes);
  if (name === 'b' || name === 'strong') return marked(inside, '**');
  if (name === 'i' || name === 'em') return marked(inside, '_');
  if (KEPT_HTML.has(name)) return marked(inside, `<${name}>`, `</${name}>`);
  return inside;
}

/** Words with a line end only for each `<br>`. */
function rawInline(nodes: Iterable<Node>): string {
  let source = '';
  for (const node of nodes) {
    if (node instanceof Element) source += inlineElement(node);
    else if (node.nodeType === Node.TEXT_NODE)
      source += outsideFormulas((node.textContent ?? '').replace(/[ \t\r\n\f]+/g, ' '), /<(?=[a-z/!])/gi, '&lt;');
  }
  return source;
}

/** Words as the site reads them: two spaces before a line end make a line break, an empty line a paragraph. */
function inlineSource(nodes: Iterable<Node>): string {
  return rawInline(nodes)
    .replace(/ +/g, ' ')
    .replace(/ ?(?:\n ?)+/g, (breaks) => (breaks.indexOf('\n') === breaks.lastIndexOf('\n') ? '  \n' : '\n\n'))
    .trim();
}

/** Marks for a code block that no line of the code itself can close. */
export function fenceMarksFor(code: string): string {
  const longest = Math.max(4, ...Array.from(code.matchAll(/^[ \t>]*(~{5,})/gm), ([, marks = '']) => marks.length));
  return '~'.repeat(longest + 1);
}

function preSource(element: Element): string {
  const code = plainText(element).replace(/\n$/, '');
  const marks = fenceMarksFor(code);
  return `${marks}\n${code}\n${marks}`;
}

function listSource(list: ParentNode, ordered: boolean): string {
  let number = list instanceof Element ? Number(list.getAttribute('start') ?? 1) || 1 : 1;
  const hasOwnBlocks = (item: Element): boolean => item.querySelector(':scope > p, :scope > pre') !== null;
  const items = Array.from(list.children, (item) => {
    const lines = blockSources(item.localName === 'li' ? item.childNodes : [item])
      .join(hasOwnBlocks(item) ? '\n\n' : '\n')
      .split('\n')
      .map((line, i) => (i && line ? LIST_INDENT + line : line));
    return `${ordered ? `${number++}.` : '-'} ${lines.join('\n')}`;
  });
  return items.join([...list.children].some(hasOwnBlocks) ? '\n\n' : '\n');
}

function tableSource(table: Element): string {
  const rows = Array.from(table.querySelectorAll('tr'), (row) =>
    Array.from(row.children, (cell) => outsideFormulas(oneLine(blockSources(cell.childNodes).join(' ')), /\|/g, '\\|')),
  );
  const lines = rows.map((cells) => `| ${cells.join(' | ')} |`);
  lines.splice(1, 0, `|${'---|'.repeat(rows[0]?.length ?? 1)}`);
  return lines.join('\n');
}

function spoilerSource(element: Element): string {
  const title = oneLine(element.querySelector('.spoiler-title')?.textContent ?? '') || 'Spoiler';
  const summary = title.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const content = element.querySelector('.spoiler-content');
  return `<spoiler summary="${summary}">\n${blockSources(content?.childNodes ?? []).join('\n\n')}\n</spoiler>`;
}

function blockElement(element: Element): string[] {
  if (element.matches(FORMULA)) return [`$$$$$$${oneLine(element.textContent)}$$$$$$`];
  if (element.matches(NOT_WRITTEN)) return [];
  const name = element.localName;
  if (name === 'pre') return [preSource(element)];
  if (name === 'hr') return ['---'];
  if (name === 'ul' || name === 'ol') return [listSource(element, name === 'ol')];
  if (name === 'table' || name === 'thead' || name === 'tbody') return [tableSource(element)];
  if (element.matches('.spoiler')) return [spoilerSource(element)];
  const inside = blockSources(element.childNodes);
  if (name === 'blockquote') return inside.length ? [asQuote(inside.join('\n\n'))] : [];
  if (/^h[1-6]$/.test(name))
    return inside.length ? [`${'#'.repeat(Number(name[1]))} ${oneLine(inside.join(' '))}`] : [];
  // Codeforces sends a formula on a line of its own as a centred formula.
  if (name === 'center') return inside.map((part) => (/^\$\$\$[^$]+\$\$\$$/.test(part) ? `$$$${part}$$$` : part));
  return inside;
}

/** The blocks of a drawn text, each as its source. Spaces between them in the HTML are no text. */
function blockSources(nodes: Iterable<Node>): string[] {
  const blocks: string[] = [];
  let words: Node[] = [];
  const endParagraph = (): void => {
    const source = inlineSource(words);
    if (source) blocks.push(source);
    words = [];
  };
  for (const node of nodes) {
    if (
      !(node instanceof Element) ||
      (!node.matches(BLOCK) && (node.matches(NOT_WRITTEN) || !node.querySelector(BLOCK)))
    ) {
      words.push(node);
      continue;
    }
    endParagraph();
    blocks.push(...blockElement(node));
  }
  endParagraph();
  return blocks;
}

/**
 * The text that makes a drawn comment, or a piece of one. A selection inside a code block has no block around it: give
 * its `<pre>` instead.
 */
export function commentSource(node: Node): string {
  if (node instanceof DocumentFragment && [...node.children].some((child) => child.localName === 'li'))
    return listSource(node, false);
  return blockSources(node instanceof DocumentFragment ? node.childNodes : [node]).join('\n\n');
}
