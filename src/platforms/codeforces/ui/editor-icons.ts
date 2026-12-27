/** Lucide icon paths (ISC license) of the text editors, on a 24 px grid. */
const BOX = 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z';

export const EDITOR_ICONS = {
  bold: ['M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8'],
  italic: ['M19 4h-9', 'M14 20H5', 'M15 4 9 20'],
  bulletList: ['M9 6h12', 'M9 12h12', 'M9 18h12', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
  numberList: [
    'M10 6h11',
    'M10 12h11',
    'M10 18h11',
    'M4 4h1v5',
    'M4 9h2',
    'M6.5 19.5H4c0-1 2.5-1.7 2.5-3S5 14.7 4 15.5',
  ],
  picture: [BOX, 'M21 15l-3.1-3.1a2 2 0 0 0-2.8 0L6 21', 'M9 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'],
  link: [
    'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
    'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  ],
  codeInLine: ['M16 18l6-6-6-6', 'M8 6l-6 6 6 6'],
  formulaOnOwnLine: ['M3 3h18', 'M3 21h18', 'M15.5 9V7.5h-7L12 12l-3.5 4.5h7V15'],
  keys: [
    'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
    'M6 9h.01',
    'M10 9h.01',
    'M14 9h.01',
    'M18 9h.01',
    'M8 13h.01',
    'M12 13h.01',
    'M16 13h.01',
    'M8 16h8',
  ],
  drafts: ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5', 'M12 7v5l3 2'],
  warn: ['M12 9v4', 'M12 17h.01', 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'],
  info: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 16v-5', 'M12 8h.01'],
  done: ['M20 6 9 17l-5-5'],
  quote: ['M17 6H3', 'M21 12H8', 'M21 18H8', 'M3 12v6'],
  down: ['M6 9l6 6 6-6'],
} as const satisfies Record<string, readonly string[]>;
