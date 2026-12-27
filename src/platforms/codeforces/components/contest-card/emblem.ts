import { el, svg } from '@/core/dom/create-element';
import type { ContestEmblemId, ParsedContestName } from '@/platforms/codeforces/contest-name';

type Shape = readonly [tag: 'path' | 'circle' | 'ellipse' | 'rect', attributes: Readonly<Record<string, string>>];

/** Arcs in the corner count the level: one for Div. 4, four for Div. 1. A kind outside the ladder has none. */
const LANES: Partial<Record<ContestEmblemId, number>> = {
  div4: 1,
  div3: 2,
  div2: 3,
  edu: 3,
  global: 4,
  div1: 4,
};

/** Kinds that carry a rank colour; the others get a neutral plate. */
const RANKED: ReadonlySet<ContestEmblemId> = new Set(['div1', 'div2', 'div3', 'div4', 'div12', 'edu', 'global']);

const NUMERALS = {
  div1: 'M20.5 19l7-5.5V35',
  div2: 'M17 19.5a7 7 0 1 1 12.2 4.7L17 35h14.5',
  div3: 'M17.5 14h13l-7.5 8.5a6.6 6.6 0 1 1-5.1 9',
  div4: 'M27.5 35V13.5L16 28.5h17',
} as const;

const line = (d: string, width = '3'): Shape => [
  'path',
  { class: 'oc-contest-emblem__line', d, 'stroke-width': width },
];
const ring = (cx: string, cy: string, r: string): Shape => [
  'circle',
  { class: 'oc-contest-emblem__line', cx, cy, r, 'stroke-width': '3' },
];
const dot = (cx: string, cy: string, r: string): Shape => ['circle', { class: 'oc-contest-emblem__solid', cx, cy, r }];
const bar = (x: string, y: string, height: string): Shape => [
  'rect',
  { class: 'oc-contest-emblem__solid', x, y, width: '5.5', height, rx: '2' },
];

const GLYPHS: Readonly<Record<Exclude<ContestEmblemId, keyof typeof NUMERALS | 'div12'>, readonly Shape[]>> = {
  edu: [
    line(
      'M24 17.5c-3.2-2.4-7.2-3-11.5-2v17c4.3-1 8.3-.4 11.5 2 3.2-2.4 7.2-3 11.5-2v-17c-4.3-1-8.3-.4-11.5 2zM24 17.5v17',
    ),
  ],
  global: [
    ring('24', '24', '11'),
    ['ellipse', { class: 'oc-contest-emblem__line', cx: '24', cy: '24', rx: '4.8', ry: '11', 'stroke-width': '3' }],
    line('M13 24h22'),
  ],
  round: [bar('13.5', '21', '14'), bar('21.25', '13', '22'), bar('29', '25', '10')],
  holiday: [
    [
      'path',
      {
        class: 'oc-contest-emblem__solid',
        d: 'M24 10.5c1 7.6 4.9 11.5 13.5 13.5-8.6 2-12.5 5.9-13.5 13.5-1-7.6-4.9-11.5-13.5-13.5 8.6-2 12.5-5.9 13.5-13.5z',
      },
    ],
  ],
  kotlin: [line('M17.5 13v22M32 13 19 24l13 11', '4')],
  fools: [
    [
      'path',
      {
        class: 'oc-contest-emblem__line',
        d: 'M18.5 19a5.5 5.5 0 1 1 8 4.9c-1.7.9-2.5 2-2.5 4v.6',
        'stroke-width': '3.6',
        transform: 'rotate(180 24 24)',
      },
    ],
    dot('24', '13.5', '2.2'),
  ],
  icpc: [
    line('M24 15 14.5 31.5h19z', '2.6'),
    dot('24', '15', '4.6'),
    dot('14.5', '31.5', '4.6'),
    dot('33.5', '31.5', '4.6'),
  ],
  olympiad: [line('M17.5 11.5 24 22l6.5-10.5'), ring('24', '29', '7.5'), dot('24', '29', '2.6')],
  cup: [
    line('M17 13h14v6a7 7 0 0 1-14 0z'),
    line('M17 15.5h-3.8a3.8 3.8 0 0 0 4.3 5.3M31 15.5h3.8a3.8 3.8 0 0 1-4.3 5.3M24 26v5M18.5 35h11'),
  ],
  challenge: [ring('24', '24', '11.5'), ring('24', '24', '5.5'), dot('24', '24', '1.8')],
  language: [line('M18.5 17l-7 7 7 7M29.5 17l7 7-7 7M26.5 14l-5 20')],
  testing: [line('M20.5 12.5h7M22 12.5v8.5l-7.2 11.6a2 2 0 0 0 1.7 3.1h15a2 2 0 0 0 1.7-3.1L26 21v-8.5M18.5 29h11')],
  generic: [line('M16.5 36V12.5M16.5 14h15l-3.8 5.2 3.8 5.3h-15')],
};

const LABELS: Readonly<Record<ContestEmblemId, string>> = {
  div1: 'Div. 1',
  div2: 'Div. 2',
  div3: 'Div. 3',
  div4: 'Div. 4',
  div12: 'Div. 1 + 2',
  edu: 'Educational',
  global: 'Global',
  round: 'Round',
  holiday: 'Hello and Good Bye',
  kotlin: 'Kotlin Heroes',
  fools: 'April Fools',
  icpc: 'ICPC',
  olympiad: 'Olympiad',
  cup: 'Cup',
  challenge: 'Challenge',
  language: 'Language',
  testing: 'Testing',
  generic: 'Contest',
};

/** What a mark stands for, in words, as the hover text of the plate. */
const KIND_WORDS: Readonly<Record<ContestEmblemId, string>> = {
  div1: 'Div. 1 round',
  div2: 'Div. 2 round',
  div3: 'Div. 3 round',
  div4: 'Div. 4 round',
  div12: 'Div. 1 + Div. 2, one contest for both',
  edu: 'Educational round',
  global: 'Global round',
  round: 'Codeforces round',
  holiday: 'Hello or Good Bye round',
  kotlin: 'Kotlin Heroes, solved in Kotlin',
  fools: 'April Fools contest',
  icpc: 'ICPC, team contest',
  olympiad: 'Olympiad',
  cup: 'Cup or championship',
  challenge: 'Challenge',
  language: 'Language round',
  testing: 'Testing round',
  generic: 'Contest',
};

const POSTER_WORDS: Readonly<Record<ContestEmblemId, string>> = {
  div1: 'DIV',
  div2: 'DIV',
  div3: 'DIV',
  div4: 'DIV',
  div12: 'DIV',
  edu: 'EDU',
  global: 'GLOBAL',
  round: 'ROUND',
  holiday: 'SPECIAL',
  kotlin: 'KOTLIN',
  fools: 'APRIL 1',
  icpc: 'ICPC',
  olympiad: 'OLYMPIAD',
  cup: 'CUP',
  challenge: 'CHALLENGE',
  language: 'LANGUAGE',
  testing: 'TESTING',
  generic: 'CONTEST',
};

const isNumeral = (id: ContestEmblemId): id is keyof typeof NUMERALS => id in NUMERALS;

const numeral = (d: string, transform: string | null, width: string): SVGElement =>
  svg('path', { class: 'oc-contest-emblem__line', d, transform, 'stroke-width': width });

function lanes(id: ContestEmblemId, x: number, y: number, step: number, width: string): SVGElement | null {
  const count = LANES[id];
  if (!count) return null;
  return svg(
    'g',
    { class: 'oc-contest-emblem__lanes', 'stroke-width': width },
    Array.from({ length: count }, (_, i) => svg('circle', { cx: x, cy: y, r: Number((step * (i + 1.6)).toFixed(2)) })),
  );
}

function mark(id: Exclude<ContestEmblemId, 'div12'>): SVGElement[] {
  return isNumeral(id)
    ? [numeral(NUMERALS[id], null, '5')]
    : GLYPHS[id].map(([tag, attributes]) => svg(tag, attributes));
}

function plateArt(id: ContestEmblemId): (SVGElement | null)[] {
  if (id !== 'div12') return [lanes(id, 48, 48, 8.5, '2.5'), ...mark(id)];
  return [
    svg('path', { class: 'oc-contest-emblem__half', d: 'M0 0h48L0 48z' }),
    svg('path', { class: 'oc-contest-emblem__cut', d: 'M49-1-1 49' }),
    numeral(NUMERALS.div1, 'translate(-1 -1.5) scale(.64)', '6.6'),
    numeral(NUMERALS.div2, 'translate(18.5 19) scale(.64)', '6.6'),
  ];
}

const SPRITE_ID = 'oc-contest-emblems';
const symbolId = (id: ContestEmblemId): string => `${SPRITE_ID}-${id}`;

/** The marks this page uses, each drawn once; every emblem points at its mark, which keeps a row at 3 added nodes. */
function drawSymbol(id: ContestEmblemId): void {
  if (document.querySelector(`#${symbolId(id)}`)) return;
  let sprite = document.querySelector<HTMLElement>(`#${SPRITE_ID}`);
  if (!sprite) {
    sprite = el('span', { class: 'oc oc-contest-sprite', id: SPRITE_ID, 'aria-hidden': 'true' }, svg('svg'));
    document.body.append(sprite);
  }
  sprite.firstElementChild?.append(svg('symbol', { id: symbolId(id), viewBox: '0 0 48 48' }, plateArt(id)));
}

const plateAttributes = (id: ContestEmblemId, hollow: boolean): Record<string, string | true | null> => ({
  'data-emblem': id,
  'data-neutral': RANKED.has(id) ? null : true,
  'data-hollow': hollow ? true : null,
});

/** "Div. 2", or "Div. 1, unrated". */
export function emblemLabel(name: Pick<ParsedContestName, 'emblem' | 'flags'>): string {
  return LABELS[name.emblem] + (name.flags.unrated ? ', unrated' : '');
}

/** The mark of a contest on its plate. It sits beside the name, which says the same, so readers skip it. */
export function contestEmblem(name: Pick<ParsedContestName, 'emblem' | 'flags'>): HTMLElement {
  drawSymbol(name.emblem);
  return el(
    'span',
    {
      class: 'oc-contest-emblem',
      'data-tip': KIND_WORDS[name.emblem] + (name.flags.unrated ? ', unrated' : ''),
      'aria-hidden': 'true',
      ...plateAttributes(name.emblem, name.flags.unrated),
    },
    svg('svg', { viewBox: '0 0 48 48' }, svg('use', { href: `#${symbolId(name.emblem)}` })),
  );
}

/** The emblem at hero size, with a word for the series at its top left. */
export function contestPoster(id: ContestEmblemId, unrated: boolean): HTMLElement {
  const art: (SVGElement | null)[] = [];
  if (id === 'div12') {
    art.push(
      svg('path', { class: 'oc-contest-emblem__half', d: 'M0 0h96v24L0 120z' }),
      svg('path', { class: 'oc-contest-emblem__cut', d: 'M97 23-1 121' }),
      numeral(NUMERALS.div1, 'translate(-4 14) scale(1.3)', '5.6'),
      numeral(NUMERALS.div2, 'translate(36 54) scale(1.3)', '5.6'),
    );
  } else {
    art.push(lanes(id, 96, 120, 17, '3'));
    if (isNumeral(id)) art.push(numeral(NUMERALS[id], 'translate(-6 20) scale(2.05)', '5.4'));
    else art.push(svg('g', { transform: 'translate(9 30) scale(1.62)' }, mark(id)));
  }
  return el(
    'span',
    {
      class: 'oc-contest-emblem oc-contest-emblem--poster',
      role: 'img',
      'aria-label': LABELS[id] + (unrated ? ', unrated' : ''),
      ...plateAttributes(id, unrated),
    },
    svg('svg', { viewBox: '0 0 96 120', 'aria-hidden': 'true' }, [
      ...art,
      svg('text', { x: 10, y: 18 }, POSTER_WORDS[id]),
    ]),
  );
}
