import { tags } from '@lezer/highlight';
import type { InlineContext, MarkdownConfig } from '@lezer/markdown';

import { noteColorValue } from './css-color';

const DOLLAR = 36;
const BACKSLASH = 92;
const OPEN_BRACKET = 91;
const CLOSE_BRACKET = 93;
const COLOR_START = {};
/** The class after a colour span's closing bracket: `{.red}`. */
const COLOR_CLASS = /^\{\.([a-z]+)\}/;

/** The closing bracket of every bracket of a text, found once per text: looking from each one takes quadratic time. */
const closingBrackets = new WeakMap<InlineContext, ReadonlyMap<number, number>>();

function closingBracketsOf(cx: InlineContext): ReadonlyMap<number, number> {
  const known = closingBrackets.get(cx);
  if (known) return known;
  const found = new Map<number, number>();
  const open: number[] = [];
  for (let pos = cx.offset; pos < cx.end; pos++) {
    const char = cx.char(pos);
    if (char === BACKSLASH) pos++;
    else if (char === OPEN_BRACKET) open.push(pos);
    else if (char === CLOSE_BRACKET) {
      const start = open.pop();
      if (start !== undefined) found.set(start, pos);
    }
  }
  closingBrackets.set(cx, found);
  return found;
}

/** The end of the colour class that follows the `]` closing the bracket at `open`, or -1. */
function colorSpanEnd(cx: InlineContext, open: number): number {
  const pos = closingBracketsOf(cx).get(open);
  if (pos === undefined) return -1;
  const name = COLOR_CLASS.exec(cx.slice(pos + 1, Math.min(cx.end, pos + 30)));
  return name?.[1] && noteColorValue(name[1]) ? pos + 1 + name[0].length : -1;
}

/**
 * Text colour as `[text]{.red}`, Pandoc's bracketed span with a class: short, readable as plain text, and left as
 * written by Markdown tools that do not know it. Parsed like a link, so the text inside keeps its formatting.
 */
export const COLOR_SYNTAX: MarkdownConfig = {
  defineNodes: [
    { name: 'ColorSpan', style: { 'ColorSpan/...': tags.special(tags.content) } },
    { name: 'ColorMark', style: tags.processingInstruction },
  ],
  parseInline: [
    {
      name: 'ColorSpanStart',
      parse(cx, next, pos) {
        if (next !== OPEN_BRACKET || colorSpanEnd(cx, pos) < 0) return -1;
        return cx.addDelimiter(COLOR_START, pos, pos + 1, true, false);
      },
      before: 'Link',
    },
    {
      name: 'ColorSpanEnd',
      parse(cx, next, pos) {
        if (next !== CLOSE_BRACKET) return -1;
        const name = COLOR_CLASS.exec(cx.slice(pos + 1, Math.min(cx.end, pos + 30)));
        if (!name) return -1;
        const index = cx.findOpeningDelimiter(COLOR_START);
        const open = index === null ? null : cx.getDelimiterAt(index);
        if (index === null || !open) return -1;
        const end = pos + 1 + name[0].length;
        const content = cx.takeContent(index);
        return cx.addElement(
          cx.elt('ColorSpan', open.from, end, [
            cx.elt('ColorMark', open.from, open.to),
            ...content,
            cx.elt('ColorMark', pos, end),
          ]),
        );
      },
      before: 'LinkEnd',
    },
  ],
};

/** Up to where each text is known to close no maths, so a line of lone dollars is not read again from each one. */
const noMathBefore = new WeakMap<InlineContext, number>();

/** The end of `$…$` maths that starts at `pos`, or -1: Pandoc's rule, so `$5 and $10` stays text. */
export function inlineMathEnd(text: string, pos: number): number {
  const first = text[pos + 1];
  if (text[pos] !== '$' || first === undefined || first === '$' || /\s/.test(first)) return -1;
  for (let at = pos + 1; at < text.length; at++) {
    const char = text[at];
    if (char === '\n') return -1;
    if (char === '\\') at++;
    else if (char === '$' && !/\s/.test(text[at - 1] ?? '') && !/\d/.test(text[at + 1] ?? '')) return at + 1;
  }
  return -1;
}

/**
 * `$…$` maths, as Codeforces statements and editorials write it. The TeX inside is not Markdown, so `$a_i + b_i$`
 * keeps its underscores instead of turning half of it italic.
 */
export const MATH_SYNTAX: MarkdownConfig = {
  defineNodes: [
    { name: 'InlineMath', style: tags.special(tags.string) },
    { name: 'InlineMathMark', style: tags.processingInstruction },
  ],
  parseInline: [
    {
      name: 'InlineMath',
      parse(cx, next, pos) {
        if (next !== DOLLAR) return -1;
        if (pos < (noMathBefore.get(cx) ?? 0)) return -1;
        const text = cx.slice(pos, cx.end);
        const end = inlineMathEnd(text, 0);
        if (end < 0) {
          // A dollar before a space or a dollar opens nothing itself, which says nothing about the ones after it.
          if (!/^\$(?:[\s$]|$)/.test(text)) {
            const lineEnd = text.indexOf('\n');
            noMathBefore.set(cx, lineEnd < 0 ? cx.end : pos + lineEnd);
          }
          return -1;
        }
        return cx.addElement(
          cx.elt('InlineMath', pos, pos + end, [
            cx.elt('InlineMathMark', pos, pos + 1),
            cx.elt('InlineMathMark', pos + end - 1, pos + end),
          ]),
        );
      },
      before: 'Escape',
    },
  ],
};
