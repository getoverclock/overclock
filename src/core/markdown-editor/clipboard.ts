import type { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { isInsideCode } from './code-place';
import { COLOR_SPAN_OPEN, noteColorValue, safeCssColor } from './css-color';
import { finishedTree } from './finished-tree';
import { NOTE_PARSER } from './inline-markdown';
import { linkInsertion, linkWords, pastedAddress, safeLinkHref } from './link-text';
import { parseTable, pastedCells } from './table-text';
import { insertTable } from './tables';

/** VS Code language ids, as it puts them on the clipboard, mapped to the fence names notes use. */
const VSCODE_LANGUAGES: Readonly<Record<string, string>> = {
  cpp: 'cpp',
  c: 'c',
  'cuda-cpp': 'cpp',
  python: 'python',
  java: 'java',
  kotlin: 'kotlin',
  csharp: 'cs',
  scala: 'scala',
  rust: 'rust',
  go: 'go',
  javascript: 'js',
  javascriptreact: 'js',
  typescript: 'ts',
  typescriptreact: 'ts',
  haskell: 'haskell',
  ocaml: 'ocaml',
  fsharp: 'fsharp',
  ruby: 'ruby',
  perl: 'perl',
  pascal: 'pascal',
  shellscript: 'bash',
};

/**
 * The fence language of pasted code, `''` for code in an unknown language, or null for text that is not code.
 * VS Code marks its copies with a `vscode-editor-data` entry that names the language; web pages and other editors
 * send code as an HTML `<pre>`.
 */
export function pastedCodeLanguage(data: Pick<DataTransfer, 'getData'>): string | null {
  const editorData = data.getData('vscode-editor-data');
  if (editorData) {
    try {
      const mode = (JSON.parse(editorData) as { mode?: unknown }).mode;
      if (mode === 'plaintext' || mode === 'markdown') return null;
      return typeof mode === 'string' ? (VSCODE_LANGUAGES[mode] ?? '') : '';
    } catch {
      return '';
    }
  }
  const html = data.getData('text/html');
  if (!html) return null;
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const blocks = [...body.children].filter((child) => child.textContent.trim());
  const only = blocks.length === 1 ? blocks[0] : undefined;
  // IDEs copy code as a `<pre>`, or as a block styled `white-space: pre` in a monospace font.
  if (!only) return null;
  const style = only.getAttribute('style') ?? '';
  const styledAsCode = /white-space:\s*pre/i.test(style) && /monospace|menlo|consolas|courier/i.test(style);
  if (only.tagName !== 'PRE' && !styledAsCode) return null;
  const named = /\blanguage-([\w+#-]+)/.exec(only.className || (only.querySelector('code')?.className ?? ''));
  return named?.[1] ?? '';
}

/** Pasted code becomes a fenced block in its language, or inline code when it is one line. */
const pasteCode = EditorView.domEventHandlers({
  paste(event, view) {
    const data = event.clipboardData;
    const text = data?.getData('text/plain').replace(/\r\n?/g, '\n') ?? '';
    const language = data && text.trim() ? pastedCodeLanguage(data) : null;
    const { from, to } = view.state.selection.main;
    if (language === null || isInsideCode(view.state, from)) return false;
    event.preventDefault();
    const code = text.replace(/\n+$/, '');
    let insert = code.includes('`') ? `\`\` ${code} \`\`` : `\`${code}\``;
    if (code.includes('\n')) {
      const line = view.state.doc.lineAt(from);
      const lead = view.state.sliceDoc(line.from, from).trim() ? '\n' : '';
      const tail = view.state.sliceDoc(to, view.state.doc.lineAt(to).to).trim() ? '\n' : '';
      insert = `${lead}\`\`\`${language}\n${code}\n\`\`\`${tail}`;
    }
    view.dispatch(view.state.replaceSelection(insert), { scrollIntoView: true, userEvent: 'input.paste' });
    return true;
  },
});

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"]/g,
    (character) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[character] ?? ''};`,
  );
}

const SKIPPED = new Set([
  'HeaderMark',
  'EmphasisMark',
  'CodeMark',
  'CodeInfo',
  'LinkMark',
  'QuoteMark',
  'ListMark',
  'StrikethroughMark',
  'HighlightMark',
  'ColorMark',
  'LinkTitle',
  'LinkLabel',
]);
const WRAPPERS: Readonly<Record<string, string>> = {
  Paragraph: 'p',
  Emphasis: 'em',
  StrongEmphasis: 'strong',
  Strikethrough: 'del',
  Highlight: 'mark',
  BulletList: 'ul',
  OrderedList: 'ol',
  ListItem: 'li',
  Blockquote: 'blockquote',
};
const INLINE_PARENTS = new Set(['Paragraph', 'Task', 'SetextHeading1', 'SetextHeading2']);

/** Markdown as HTML for the clipboard, so a paste into a document, chat or mail keeps the formatting. */
export function markdownToHtml(markdown: string): string {
  const render = (node: SyntaxNode): string => {
    const children = (): string => {
      let out = '';
      let at = node.from;
      for (let child = node.firstChild; child; child = child.nextSibling) {
        out += gap(markdown.slice(at, child.from)) + render(child);
        at = child.to;
      }
      return out + gap(markdown.slice(at, node.to));
    };
    const gap = (text: string): string => {
      const html = escapeHtml(text);
      return INLINE_PARENTS.has(node.name) || node.name.startsWith('ATXHeading') ? html.replace(/\n/g, '<br>') : html;
    };
    const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(node.name)?.[1];
    if (heading) return `<h${heading}>${children().trim()}</h${heading}>`;
    if (SKIPPED.has(node.name)) return '';
    // Tight list items hold a bare paragraph; a <p> there would add space between items in the pasted copy.
    if (node.name === 'Paragraph' && node.parent?.name === 'ListItem') return children().trim();
    const wrapper = WRAPPERS[node.name];
    if (wrapper) return `<${wrapper}>${children().trim()}</${wrapper}>`;
    switch (node.name) {
      case 'Document':
        return children();
      case 'InlineCode':
        return `<code>${escapeHtml(markdown.slice(node.firstChild?.to ?? node.from, node.lastChild?.from ?? node.to))}</code>`;
      case 'FencedCode': {
        const info = node.getChild('CodeInfo');
        const code = node.getChild('CodeText');
        const language = info ? ` class="language-${escapeHtml(markdown.slice(info.from, info.to))}"` : '';
        return `<pre><code${language}>${code ? escapeHtml(markdown.slice(code.from, code.to)) : ''}</code></pre>`;
      }
      case 'CodeBlock':
        return `<pre><code>${escapeHtml(markdown.slice(node.from, node.to))}</code></pre>`;
      case 'TaskMarker':
        return /x/i.test(markdown.slice(node.from + 1, node.from + 2)) ? '☑' : '☐';
      case 'HorizontalRule':
        return '<hr>';
      case 'Table': {
        const table = parseTable(markdown.slice(node.from, node.to));
        if (!table) return escapeHtml(markdown.slice(node.from, node.to));
        const row = (cells: readonly string[], tag: string): string =>
          `<tr>${cells.map((cell) => `<${tag}>${markdownToHtml(cell).replace(/^<p>|<\/p>$/g, '')}</${tag}>`).join('')}</tr>`;
        const [head = [], ...body] = table.rows;
        return `<table>${row(head, 'th')}${body.map((cells) => row(cells, 'td')).join('')}</table>`;
      }
      case 'HardBreak':
        return '<br>';
      case 'Link':
      case 'Image': {
        const url = node.getChild('URL');
        if (!url) return escapeHtml(markdown.slice(node.from, node.to));
        const href = safeLinkHref(markdown.slice(url.from, url.to));
        const marks = node.getChildren('LinkMark');
        const label = linkWords(markdown.slice(marks[0]?.to ?? node.from, marks[1]?.from ?? node.to));
        return href ? `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>` : escapeHtml(label);
      }
      case 'URL': {
        const text = markdown.slice(node.from, node.to);
        const href = safeLinkHref(text);
        return href ? `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>` : escapeHtml(text);
      }
      case 'ColorSpan': {
        const close = node.lastChild;
        const name = close ? /\{\.([a-z]+)\}/.exec(markdown.slice(close.from, close.to))?.[1] : undefined;
        const color = name ? noteColorValue(name) : null;
        return color ? `<span style="color: ${color}">${children()}</span>` : children();
      }
      case 'InlineMath':
        return escapeHtml(markdown.slice(node.from, node.to));
      case 'HTMLTag': {
        const tag = markdown.slice(node.from, node.to);
        const color = COLOR_SPAN_OPEN.exec(tag)?.[1];
        const safe = color ? safeCssColor(color) : null;
        if (safe) return `<span style="color: ${safe}">`;
        return /^<\/span\s*>$/i.test(tag) ? '</span>' : '';
      }
      default:
        return children();
    }
  };
  return render(NOTE_PARSER.parse(markdown).topNode);
}

function codeBlockAround(state: EditorState, from: number, to: number): { language: string } | null {
  for (let node: SyntaxNode | null = finishedTree(state).resolveInner(from, 1); node; node = node.parent) {
    if (node.name !== 'FencedCode') continue;
    const code = node.getChild('CodeText');
    if (!code || from < code.from || to > code.to) return null;
    const info = node.getChild('CodeInfo');
    return { language: info ? state.sliceDoc(info.from, info.to) : '' };
  }
  return null;
}

/** Copy and cut put the Markdown as plain text and its formatting as HTML; code inside a block copies as code. */
function copySelection(event: ClipboardEvent, view: EditorView, cut: boolean): boolean {
  const { state } = view;
  const ranges = state.selection.ranges.filter((range) => !range.empty);
  // An empty selection copies its whole line, which CodeMirror does itself.
  if (!event.clipboardData || ranges.length === 0) return false;
  const text = ranges.map((range) => state.sliceDoc(range.from, range.to)).join(state.lineBreak);
  const first = ranges[0];
  const block = ranges.length === 1 && first ? codeBlockAround(state, first.from, first.to) : null;
  const language = block?.language ? ` class="language-${escapeHtml(block.language)}"` : '';
  event.preventDefault();
  event.clipboardData.clearData();
  event.clipboardData.setData('text/plain', text);
  event.clipboardData.setData(
    'text/html',
    block ? `<pre><code${language}>${escapeHtml(text)}</code></pre>` : markdownToHtml(text),
  );
  if (cut) view.dispatch({ changes: ranges, scrollIntoView: true, userEvent: 'delete.cut' });
  return true;
}

const copyWithFormatting = EditorView.domEventHandlers({
  copy: (event, view) => copySelection(event, view, false),
  cut: (event, view) => copySelection(event, view, true),
});

/** A pasted sheet range becomes a table, and a pasted address a link; over selected words the words become the link. */
const pasteTableOrLink = EditorView.domEventHandlers({
  paste(event, view) {
    const { state } = view;
    const { from, to } = state.selection.main;
    if (!event.clipboardData || isInsideCode(state, from)) return false;
    const cells = pastedCells(event.clipboardData);
    if (cells) {
      event.preventDefault();
      const table = { rows: cells, align: cells[0]?.map(() => '' as const) ?? [] };
      if (from !== to) view.dispatch(state.replaceSelection(''), { userEvent: 'input.paste' });
      return insertTable(table, { row: cells.length - 1, column: Infinity })(view);
    }
    const address = pastedAddress(event.clipboardData.getData('text/plain'));
    if (!address) return false;
    // Inside the address of a link, or over text that already holds a link or several lines, it pastes as it is.
    const addresses: { from: number; to: number }[] = [];
    finishedTree(state).iterate({
      from,
      to,
      enter: ({ name, from: start, to: end }) => {
        if (name === 'URL') addresses.push({ from: start, to: end });
      },
    });
    const pastesAsText =
      from === to
        ? addresses.some((url) => from > url.from && to < url.to)
        : state.sliceDoc(from, to).includes('\n') || addresses.some((url) => url.from < to && url.to > from);
    if (pastesAsText) return false;
    event.preventDefault();
    view.dispatch(linkInsertion(state, from, to, address, state.sliceDoc(from, to)), { userEvent: 'input.paste' });
    return true;
  },
});

/** Paste code as code, cells as a table and addresses as links, and copy with formatting. */
export function noteClipboard() {
  return [pasteCode, pasteTableOrLink, copyWithFormatting];
}
