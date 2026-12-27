import { tags } from '@lezer/highlight';
import type { MarkdownConfig } from '@lezer/markdown';

const EQUALS = 61;
const HIGHLIGHT_DELIMITER = { resolve: 'Highlight', mark: 'HighlightMark' };

/**
 * `==text==` highlights, as Obsidian writes them. Markdown has no syntax for text colour, so this is the common way
 * to mark a phrase. Parsed like GitHub's `~~strikethrough~~`.
 */
export const HIGHLIGHT_SYNTAX: MarkdownConfig = {
  defineNodes: [
    { name: 'Highlight', style: { 'Highlight/...': tags.special(tags.content) } },
    { name: 'HighlightMark', style: tags.processingInstruction },
  ],
  parseInline: [
    {
      name: 'Highlight',
      parse(cx, next, pos) {
        if (next !== EQUALS || cx.char(pos + 1) !== EQUALS || cx.char(pos + 2) === EQUALS) return -1;
        const before = cx.slice(pos - 1, pos);
        const after = cx.slice(pos + 2, pos + 3);
        return cx.addDelimiter(HIGHLIGHT_DELIMITER, pos, pos + 2, !/^\s?$/.test(after), !/^\s?$/.test(before));
      },
      after: 'Emphasis',
    },
  ],
};
