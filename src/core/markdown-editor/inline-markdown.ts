import type { SyntaxNode } from '@lezer/common';
import { GFM, parser as markdownParser } from '@lezer/markdown';

import { el } from '@/core/dom/create-element';
import { texToPlainText } from '@/core/format/markdown-text';
import { siteLabel, youTubeVideo } from '@/core/format/web-links';

import { noteColorValue } from './css-color';
import { HIGHLIGHT_SYNTAX } from './highlight-syntax';
import { linkWords, safeLinkHref } from './link-text';
import { COLOR_SYNTAX, MATH_SYNTAX } from './note-syntax';

/** The Markdown a note is written in, for text outside the editor: a table cell or the clipboard. */
export const NOTE_PARSER = markdownParser.configure([GFM, HIGHLIGHT_SYNTAX, COLOR_SYNTAX, MATH_SYNTAX]);

const CLASSES: Readonly<Record<string, string>> = {
  StrongEmphasis: 'cm-md-strong',
  Emphasis: 'cm-md-em',
  Strikethrough: 'cm-md-strike',
  Highlight: 'cm-md-highlight',
};

/** One line of Markdown as elements and text nodes. Tags in the text stay text: no HTML is ever made from a note. */
export function inlineMarkdown(markdown: string): (Node | string)[] {
  const drawLink = (href: string, words: string): HTMLElement =>
    el('span', { class: 'cm-md-link', role: 'link', title: href, 'data-oc-href': href }, words);
  const draw = (node: SyntaxNode): (Node | string)[] => {
    const text = markdown.slice(node.from, node.to);
    const children = (): (Node | string)[] => {
      const out: (Node | string)[] = [];
      let at = node.from;
      for (let child = node.firstChild; child; child = child.nextSibling) {
        out.push(markdown.slice(at, child.from), ...draw(child));
        at = child.to;
      }
      out.push(markdown.slice(at, node.to));
      return out;
    };
    const className = CLASSES[node.name];
    if (className) return [el('span', { class: className }, children())];
    switch (node.name) {
      case 'EmphasisMark':
      case 'StrikethroughMark':
      case 'HighlightMark':
      case 'ColorMark':
        return [];
      case 'Escape':
        return [text.slice(1)];
      case 'InlineCode':
        return [
          el(
            'span',
            { class: 'cm-md-code cm-md-mono' },
            markdown.slice(node.firstChild?.to, node.lastChild?.from).trim(),
          ),
        ];
      case 'InlineMath':
        return [el('span', { class: 'cm-md-math' }, texToPlainText(text.slice(1, -1)))];
      case 'ColorSpan': {
        const name = /\{\.([a-z]+)\}$/.exec(text)?.[1] ?? '';
        return [el('span', { class: 'cm-md-color oc-ink', style: { '--oc-ink': noteColorValue(name) } }, children())];
      }
      case 'Link':
      case 'Image': {
        const url = node.getChild('URL');
        const [open, close] = node.getChildren('LinkMark');
        if (!url || !open || !close) return [text];
        const href = safeLinkHref(markdown.slice(url.from, url.to));
        const words = linkWords(markdown.slice(open.to, close.from));
        return [href ? drawLink(href, words || siteLabel(href).site) : words];
      }
      case 'Autolink':
      case 'URL': {
        const address = text.replace(/^<|>$/g, '');
        const href = /^(?:https?:\/\/|www\.)/i.test(address) ? safeLinkHref(address) : null;
        if (!href) return [address];
        const { site, page } = siteLabel(href);
        return [drawLink(href, youTubeVideo(href) ? 'YouTube video' : page ? `${site}/${page}` : site)];
      }
      default:
        // A cell such as `# x` or `- x` is plain text in a table, so only the marks above are read.
        return node.name === 'Document' || node.name === 'Paragraph' ? children() : [text];
    }
  };
  return draw(NOTE_PARSER.parse(markdown).topNode).filter((part) => part !== '');
}
