import logo from '@/assets/logo/32.svg';
import { type Children, el } from '@/core/dom/create-element';
import { shortcutLabel } from '@/core/dom/keyboard';
import { rankColor } from '@/platforms/codeforces/ranks';
import type { Settings } from '@/settings/settings';
import type { PaletteTheme } from '@/themes/theme-model';

import { hiddenIcon } from './drawings';

export type Scene = 'list' | 'problem' | 'note' | 'search' | 'submit' | 'read';

type State = 'solved' | 'tried' | '';
type Row = readonly [
  letter: string,
  round: number,
  name: string,
  tags: readonly string[],
  rating: number,
  solved: number,
  state: State,
];

/** Every problem, contest and number of the preview is invented. */
const ROWS: readonly Row[] = [
  ['E', 41, 'Quiet Elevators', ['graphs', 'dsu'], 2150, 612, ''],
  ['D', 41, 'Paper Lanterns', ['dp', 'bitmasks'], 1920, 1874, 'tried'],
  ['C', 41, 'Lantern Bridge', ['binary search', 'greedy'], 1610, 4306, 'solved'],
  ['B', 41, 'Two Kettles', ['math', 'greedy'], 1240, 9127, 'solved'],
  ['A', 41, 'Odd Stairs', ['implementation'], 820, 14950, 'solved'],
  ['F', 40, 'Harbour Lights', ['flows', 'graphs'], 2480, 188, ''],
  ['E', 40, 'Mirror Garden', ['hashing', 'strings'], 2110, 740, ''],
  ['D', 40, 'Slow Trains', ['shortest paths'], 1830, 2016, 'tried'],
  ['C', 40, 'Tea for Seven', ['two pointers'], 1470, 5521, 'solved'],
  ['B', 40, 'Folded Maps', ['geometry', 'math'], 1180, 8804, ''],
  ['A', 40, 'Last Biscuit', ['games'], 800, 15230, 'solved'],
];
const PROBLEM = 'C. Lantern Bridge';
const ROUND = 'Practice Round 41';
const RATING = 1610;
const INPUT = '5 2\n3 4 9 8 7';
const OUTPUT = '2';

const box = (className: string, ...children: Children[]): HTMLElement => el('div', { class: className }, children);
const span = (className: string, ...children: Children[]): HTMLElement => el('span', { class: className }, children);

const hidden = (label = ''): HTMLElement => span('shut', hiddenIcon(), label);

/** A solved problem shows its rating and tags again, as "Show them again after you solve it" does. */
function rating(value: number, isSolved: boolean, { ratingDisplay, revealAfterSolve }: Settings): HTMLElement {
  const isShown = isSolved && revealAfterSolve;
  if (ratingDisplay === 'hidden' && !isShown) return hidden();
  const isColorOnly = ratingDisplay === 'color' && !isShown;
  return el('span', { class: 'rt', style: { '--r': rankColor(value) } }, isColorOnly ? el('i') : String(value));
}

const tagsOf = (names: readonly string[], isSolved: boolean, { hideTags, revealAfterSolve }: Settings): Children =>
  hideTags && !(isSolved && revealAfterSolve) ? hidden('Tags') : names.join(', ');

const themeBar = (): HTMLElement =>
  box(
    'pbar',
    el('strong', {}, 'Codeforces'),
    span('x', 'Home'),
    span('', 'Contests'),
    span('on', 'Problemset'),
    span('x', 'Practice'),
    span('x', 'Rating'),
    span('jump', 'Jump to', el('kbd', {}, shortcutLabel('Mod-k'))),
  );

const classicBar = (): HTMLElement[] => [
  box('word', 'Codeforces'),
  box(
    'cbar',
    ['HOME', 'CONTESTS', 'GYM', 'PROBLEMSET', 'GROUPS', 'RATING', 'EDU', 'CALENDAR', 'HELP'].map((name) =>
      span(name === 'PROBLEMSET' ? 'on' : '', name),
    ),
  ),
];

const classicPage = (main: HTMLElement, sideTitle: string, sideText: Children): HTMLElement =>
  box('pg cl', classicBar(), box('cgrid', main, box('rb sidebar', el('h5', {}, `→ ${sideTitle}`), box('x', sideText))));

function classicList(settings: Settings, at: number): HTMLElement {
  const link = (text: string): HTMLElement => el('u', {}, text);
  const rows = ROWS.map(([letter, round, name, tags, value, solved, state], i) =>
    el('tr', { class: `${state} ${i === at ? 'at' : ''}` }, [
      el('td', { class: 'cn' }, link(`${String(round)}${letter}`)),
      el('td', { class: 'l' }, [link(name), el('small', {}, tagsOf(tags, state === 'solved', settings))]),
      el('td', {}, rating(value, state === 'solved', settings)),
      el('td', { class: 'cn' }, link(`x${String(solved)}`)),
    ]),
  );
  return classicPage(
    box(
      'rb',
      el('table', { class: 'ct' }, [
        el('tr', {}, [
          el('th', { class: 'cn c1' }, '#'),
          el('th', { class: 'l' }, 'Name'),
          el('th', { class: 'c2' }, 'Rating'),
          el('th', { class: 'cn c3' }, 'Solved'),
        ]),
        ...rows,
      ]),
    ),
    'Pay attention',
    [el('b', {}, 'Before contest'), el('br'), link('Practice Round 42 (Div. 2)'), el('br'), '2 days'],
  );
}

function themeList(settings: Settings, at: number): HTMLElement {
  const rows = ROWS.map(([letter, round, name, tags, value, solved, state], i) =>
    box(
      `tr ${state} ${i === at ? 'at' : ''}`,
      span('tl', letter),
      span('no', String(round)),
      span('nm', name),
      span('tg', tagsOf(tags, state === 'solved', settings)),
      rating(value, state === 'solved', settings),
      span('sv', solved.toLocaleString('en')),
    ),
  );
  const head = box(
    'tr h',
    ['#', '', 'Name', 'Tags', 'Rating', 'Solved'].map((name) => span('', name)),
  );
  return box(
    'pg',
    themeBar(),
    box('ph', 'Problemset'),
    box(settings.problemRowColours ? 'tb rowcol' : 'tb', head, rows),
  );
}

const variable = (name: string, index?: string): HTMLElement =>
  el('var', {}, [name, index ? el('sub', {}, index) : null]);

const story = (): HTMLElement[] => [
  el('p', {}, [
    ...['A bridge has ', variable('n'), ' lanterns in a row. Lantern ', variable('i'), ' shines with brightness '],
    ...[variable('a', 'i'), '. Mira cuts the row into at most ', variable('k'), ' parts. '],
    'Each part is one lantern or several lanterns next to each other.',
  ]),
  el('p', {}, [
    'The bridge is calm if, in every part, the brightest and the dimmest lantern differ by at most ',
    ...[variable('d'), '. Find the smallest ', variable('d'), ' for which Mira can make the bridge calm.'],
  ]),
];

/** The parts between `|` are colored: the letter before the colon names the kind. */
const CODE = `|k:#include| |s:<bits/stdc++.h>|
|k:using namespace| std;

|t:int| |f:main|() {
  |t:int| n, k;
  cin >> n >> k;
  |t:vector|<|t:int|> a(n);
  |k:for| (|t:int|& x : a) cin >> x;
  |t:int| lo = |n:0|, hi = |n:1e9|;
  |k:while| (lo < hi) {
    |t:int| d = (lo + hi) / |n:2|;
    |k:if| (|f:parts|(a, d) <= k) hi = d;
    |k:else| lo = d + |n:1|;
  }
  cout << lo;
}`;

function code(lines = Infinity): HTMLElement {
  const parts = CODE.split('\n').slice(0, lines).join('\n').split('|');
  return el(
    'pre',
    {},
    parts.map((part) => {
      const colored = /^([kstfn]):(.*)$/.exec(part);
      return colored ? span(colored[1] ?? '', colored[2]) : part;
    }),
  );
}

const editor = (isAccepted = false, lines?: number): HTMLElement =>
  box(
    'box',
    el('header', {}, ['Submit solution', span('', 'C++ 23')]),
    code(lines),
    el('footer', {}, [isAccepted ? span('acc', '✓ Accepted') : null, span('', 'Run samples'), span('sub', 'Submit')]),
  );

const samples = (title = 'Sample 1'): HTMLElement =>
  box(
    'box',
    el('header', {}, title),
    box(
      'io',
      el('div', {}, [el('small', {}, 'Input'), el('pre', {}, INPUT)]),
      el('div', {}, [el('small', {}, 'Expected'), el('pre', {}, OUTPUT)]),
    ),
  );

const limits = (...more: Children[]): HTMLElement => box('lim', span('', '2 seconds'), span('', '256 megabytes'), more);

function classicProblem(isSubmit: boolean): HTMLElement {
  return classicPage(
    box(
      'cst',
      el('h3', {}, PROBLEM),
      box('lim', 'time limit per test: 2 seconds', el('br'), 'memory limit per test: 256 megabytes'),
      isSubmit ? null : story(),
      box('smp', el('b', {}, 'Input'), el('pre', {}, INPUT), el('b', {}, 'Output'), el('pre', {}, OUTPUT)),
      isSubmit ? editor(true, 9) : null,
    ),
    ROUND,
    [el('b', {}, 'Finished'), el('br'), el('u', {}, 'Practice')],
  );
}

function themeProblem(settings: Settings, layout: Settings['problemLayout'], isSubmit: boolean): HTMLElement {
  const head = [el('h3', {}, PROBLEM), limits(rating(RATING, false, settings))];
  if (layout === 'column') {
    const work = box('pair', samples(), isSubmit ? editor(true, 11) : editor());
    return box('pg', themeBar(), box('pb column', box('st', head, isSubmit ? null : story(), work)));
  }
  const statement = box(
    'st',
    head,
    story(),
    el('h4', {}, 'Input'),
    el('p', {}, [
      'The first line has two integers ',
      ...[variable('n'), ' and ', variable('k'), '. The second line has ', variable('n')],
      ' integers, the brightness of each lantern.',
    ]),
    el('h4', {}, 'Output'),
    el('p', {}, ['Print one integer: the smallest ', variable('d'), '.']),
  );
  const work = layout === 'desk' ? [samples(), editor()] : [editor(), samples('Tests')];
  return box('pg', themeBar(), box(`pb ${layout}`, statement, box('pair', work)));
}

const palette = (): HTMLElement[] => {
  const result = (name: string, kind: string, isFirst = false): HTMLElement =>
    el('li', { class: isFirst ? 'at' : '' }, [name, el('small', {}, kind)]);
  return [
    box('veil'),
    box(
      'pal',
      box('pal__q', 'lantern', el('i')),
      el('ul', {}, [
        result(PROBLEM, ROUND, true),
        result('D. Paper Lanterns', ROUND),
        result(`${ROUND} (Div. 2)`, 'Contest'),
        result('Problemset', 'Page'),
        result('Theme: Overclock Dark', 'Setting'),
      ]),
    ),
  ];
};

const notification = (): HTMLElement =>
  box(
    'note',
    el('img', { src: logo, width: 32, height: 32, alt: '' }),
    el('div', {}, [el('b', {}, `Accepted: 41C Lantern Bridge`), '93 ms · 4100 KB']),
  );

/** The page of the scene as it looks with `settings`, and what lies over it. */
export function drawScene(
  scene: Scene,
  theme: PaletteTheme | null,
  settings: Settings,
  isNotified: boolean,
): HTMLElement[] {
  const list = (at = -1): HTMLElement => (theme ? themeList(settings, at) : classicList(settings, at));
  switch (scene) {
    case 'list':
      return [list()];
    case 'note':
      return [list(), ...(isNotified ? [notification()] : [])];
    case 'problem':
      return [theme ? themeProblem(settings, settings.problemLayout, false) : classicProblem(false)];
    case 'submit':
      return [theme ? themeProblem(settings, 'column', true) : classicProblem(true)];
    case 'search':
      return [list(), ...palette()];
    case 'read':
      return [list(2), box('peek', box('st', el('h3', {}, PROBLEM), limits(), story()))];
  }
}
