/** The kinds of things the palette finds, in the order their groups always have under the best match. */
export type SearchKind =
  'people' | 'problems' | 'contests' | 'organizations' | 'places' | 'settings' | 'pages' | 'notes';

export interface KindInfo {
  readonly id: SearchKind;
  /** The heading of its group. */
  readonly heading: string;
  /** The word on its button, which is also what a person types before ":" to search this kind only. */
  readonly label: string;
  readonly icon: readonly string[];
}

export const GEAR_ICON = [
  'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z',
  'M10.3 3.2h3.4l.5 2.6 1.9 1.1 2.5-.9 1.7 3-2 1.7v2.200l2 1.700-1.700 3-2.500-.9-1.900 1.100-.5 2.600h-3.400l-.5-2.600-1.900-1.100-2.500.9-1.700-3 2-1.700v-2.200l-2-1.700 1.700-3 2.500.9 1.900-1.100z',
];

export const KINDS: readonly KindInfo[] = [
  {
    id: 'people',
    heading: 'People',
    label: 'People',
    icon: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4.500 20.500a7.500 7.500 0 0 1 15 0'],
  },
  {
    id: 'problems',
    heading: 'Problems',
    label: 'Problems',
    icon: ['m8 8-4 4 4 4', 'm16 8 4 4-4 4', 'm13.500 5-3 14'],
  },
  {
    id: 'contests',
    heading: 'Contests',
    label: 'Contests',
    icon: [
      'M7 4h10v6a5 5 0 0 1-10 0z',
      'M7 6H4v1.500A3.500 3.500 0 0 0 7.500 11',
      'M17 6h3v1.500a3.500 3.500 0 0 1-3.500 3.500',
      'M12 15v5',
      'M8.500 20h7',
    ],
  },
  {
    id: 'organizations',
    heading: 'Organizations',
    label: 'Organizations',
    icon: ['M5 20.500v-17h9v17', 'M14 9.500h5v11', 'M3 20.500h18', 'M8 8h3', 'M8 12h3', 'M8 16h3'],
  },
  {
    id: 'places',
    heading: 'Places',
    label: 'Places',
    icon: [
      'M12 21s7-6.200 7-11.500a7 7 0 1 0-14 0C5 14.800 12 21 12 21z',
      'M12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
    ],
  },
  { id: 'settings', heading: 'Overclock settings', label: 'Settings', icon: GEAR_ICON },
  {
    id: 'pages',
    heading: 'Pages and actions',
    label: 'Pages',
    icon: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M9 12h6', 'M9 16h6'],
  },
  {
    id: 'notes',
    heading: 'Your notes',
    label: 'Notes',
    icon: ['M5 4h14v11l-5 5H5z', 'M14 20v-5h5', 'M8.500 9h7', 'M8.500 12.500h4'],
  },
];

const kindById = Object.fromEntries(KINDS.map((kind) => [kind.id, kind])) as Record<SearchKind, KindInfo>;
export const kindInfo = (id: SearchKind): KindInfo => kindById[id];

/** Other words before ":" that a person may type for a kind. */
const SCOPE_WORDS: Readonly<Record<string, SearchKind>> = {
  ...Object.fromEntries(KINDS.map(({ id }) => [id, id])),
  person: 'people',
  friends: 'people',
  problem: 'problems',
  contest: 'contests',
  organization: 'organizations',
  institute: 'organizations',
  institutes: 'organizations',
  institution: 'organizations',
  institutions: 'organizations',
  university: 'organizations',
  universities: 'organizations',
  school: 'organizations',
  schools: 'organizations',
  company: 'organizations',
  companies: 'organizations',
  place: 'places',
  country: 'places',
  countries: 'places',
  city: 'places',
  setting: 'settings',
  page: 'pages',
  note: 'notes',
};

/** The kind and the text of "organizations: iit"; null for a search of everything. */
export function parseScope(query: string): { readonly kind: SearchKind; readonly text: string } | null {
  const [, word = '', text = ''] = /^([a-z]+):\s*(.*)$/i.exec(query) ?? [];
  const kind = Object.hasOwn(SCOPE_WORDS, word.toLowerCase()) ? SCOPE_WORDS[word.toLowerCase()] : undefined;
  return kind ? { kind, text: text.trim() } : null;
}

export const scopedQuery = (kind: SearchKind, text: string): string => `${kind}: ${text}`;
