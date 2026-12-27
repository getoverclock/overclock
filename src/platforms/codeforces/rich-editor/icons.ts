import { EDITOR_ICONS } from '@/platforms/codeforces/ui/editor-icons';

/** Lucide icon paths (ISC license) of the rich text editor, on a 24 px grid. */
export const RICH_ICONS = {
  bold: EDITOR_ICONS.bold,
  italic: EDITOR_ICONS.italic,
  bulletList: EDITOR_ICONS.bulletList,
  numberList: EDITOR_ICONS.numberList,
  link: EDITOR_ICONS.link,
  picture: EDITOR_ICONS.picture,
  drafts: EDITOR_ICONS.drafts,
  /** A large and a small letter: the button that shows the tools. */
  letters: ['M3 18 8 6l5 12', 'M4.7 14h6.6', 'M21 11.5V18', 'M21 14.8a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
  send: ['M12 19V5', 'm5 12 7-7 7 7'],
  more: ['M4.5 12h1', 'M11.5 12h1', 'M18.5 12h1'],
  underline: ['M6 4v6a6 6 0 0 0 12 0V4', 'M4 20h16'],
  strike: ['M16 4H9a3 3 0 0 0-2.83 4', 'M14 12a4 4 0 0 1 0 8H6', 'M4 12h16'],
  subscript: ['m4 5 8 8', 'm12 5-8 8', 'M20 19h-4c0-1.5.44-2 1.5-2.5S20 15.33 20 14c0-1.2-2.8-1.6-3.7 0'],
  superscript: ['m4 19 8-8', 'm12 19-8-8', 'M20 12h-4c0-1.5.44-2 1.5-2.5S20 8.33 20 7c0-1.2-2.8-1.6-3.7 0'],
  alignLeft: ['M21 6H3', 'M15 12H3', 'M17 18H3'],
  alignCenter: ['M21 6H3', 'M17 12H7', 'M19 18H5'],
  alignRight: ['M21 6H3', 'M21 12H9', 'M21 18H7'],
  alignFull: ['M21 6H3', 'M21 12H3', 'M21 18H3'],
  indent: ['M21 12H11', 'M21 18H11', 'M21 6H11', 'm3 8 4 4-4 4'],
  outdent: ['M21 12H11', 'M21 18H11', 'M21 6H11', 'm7 8-4 4 4 4'],
  rule: ['M4 12h16'],
  table: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M3 9h18', 'M3 15h18', 'M12 3v18'],
  undo: ['M3 7v6h6', 'M21 17a9 9 0 0 0-15-6.7L3 13'],
  redo: ['M21 7v6h-6', 'M3 17a9 9 0 0 1 15-6.7L21 13'],
  clear: ['M4 7V4h16v3', 'M5 20h6', 'M13 4 8 20', 'm15 15 5 5', 'm20 15-5 5'],
} as const satisfies Record<string, readonly string[]>;

export type RichIcon = keyof typeof RICH_ICONS;
