/** A formatting action of the note toolbar. */
export type MarkdownFormat =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'highlight'
  | 'code'
  | 'codeBlock'
  | 'heading'
  | 'bulletList'
  | 'numberedList'
  | 'taskList'
  | 'quote'
  | 'link'
  | 'table';

/** From the text of a note to its formatting tools, where Tab cannot go. The key other text editors use for it. */
export const NOTE_TOOLS_KEY = 'Alt-F10';

/**
 * Shortcuts, following Obsidian and Google Docs where they agree: Mod-b, Mod-i and Mod-k as everywhere, lists on
 * Mod-Shift-7, 8 and 9, headings on Mod-Alt-1 to 3. A table is on G for grid, because Mod-Alt-t opens a terminal on
 * many Linux desktops. `Mod` is Cmd on a Mac and Ctrl elsewhere.
 */
export const FORMAT_SHORTCUTS: Readonly<Record<MarkdownFormat, string>> = {
  bold: 'Mod-b',
  italic: 'Mod-i',
  strike: 'Mod-Shift-x',
  highlight: 'Mod-Shift-h',
  code: 'Mod-e',
  codeBlock: 'Mod-Alt-c',
  heading: 'Mod-Alt-h',
  bulletList: 'Mod-Shift-8',
  numberedList: 'Mod-Shift-7',
  taskList: 'Mod-Shift-9',
  quote: 'Mod-Shift-.',
  link: 'Mod-k',
  table: 'Mod-Alt-g',
};

interface FormatTool {
  readonly label: string;
  /** What the action writes, for people who type Markdown. */
  readonly syntax: string;
  /** Lucide icon paths (ISC license). */
  readonly icon: readonly string[];
}

/** The word, the icon and the syntax of each action, for the toolbar and the `/` menu. */
export const FORMAT_TOOLS: Readonly<Record<MarkdownFormat, FormatTool>> = {
  bold: { label: 'Bold', syntax: '**bold**', icon: ['M6 4h8a4 4 0 0 1 0 8H6z', 'M6 12h9a4 4 0 0 1 0 8H6z'] },
  italic: { label: 'Italic', syntax: '*italic*', icon: ['M19 4h-9', 'M14 20H5', 'M15 4 9 20'] },
  strike: {
    label: 'Strikethrough',
    syntax: '~~strike~~',
    icon: ['M16 4H9a3 3 0 0 0-2.83 4', 'M14 12a4 4 0 0 1 0 8H6', 'M4 12h16'],
  },
  highlight: {
    label: 'Highlight',
    syntax: '==highlight==',
    icon: ['m9 11-6 6v3h9l3-3', 'm22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4'],
  },
  code: { label: 'Inline code', syntax: '`code`', icon: ['m16 18 6-6-6-6', 'm8 6-6 6 6 6'] },
  heading: { label: 'Heading', syntax: '# Heading', icon: ['M6 12h12', 'M6 20V4', 'M18 20V4'] },
  bulletList: {
    label: 'Bulleted list',
    syntax: '- item',
    icon: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  },
  numberedList: {
    label: 'Numbered list',
    syntax: '1. item',
    icon: ['M10 6h11', 'M10 12h11', 'M10 18h11', 'M4 6h1v4', 'M4 10h2', 'M6 18H4c0-1 2-2 2-3s-1-1.5-2-1'],
  },
  taskList: {
    label: 'Checklist',
    syntax: '- [ ] task',
    icon: ['m3 17 2 2 4-4', 'm3 7 2 2 4-4', 'M13 6h8', 'M13 12h8', 'M13 18h8'],
  },
  quote: { label: 'Quote', syntax: '> quote', icon: ['M17 6H3', 'M21 12H8', 'M21 18H8', 'M3 12v6'] },
  link: {
    label: 'Link',
    syntax: '[text](https://…)',
    icon: [
      'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
      'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
    ],
  },
  table: {
    label: 'Table',
    syntax: '| a | b |',
    icon: [
      'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
      'M3 9h18',
      'M3 15h18',
      'M12 3v18',
    ],
  },
  codeBlock: {
    label: 'Code block',
    syntax: '```go … ```',
    icon: [
      'M10 9.5 8 12l2 2.5',
      'm14 9.5 2 2.5-2 2.5',
      'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
    ],
  },
};
