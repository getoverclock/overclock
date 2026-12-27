import { DEFAULT_TOP_BAR, normalizeTopBar } from './bar-styles';
import {
  colorsOfMark,
  findHomeMark,
  firstColorOfMark,
  formsOfMark,
  HOME_MARKS,
  marksInPicker,
  readHomeMark,
} from './home-marks';

/** Every mark and colour that a person could save and that left or changed since, and what this version shows: `<colour> <mark>/<colour>`. */
const SAVED_BEFORE: Readonly<Record<string, string>> = {
  'logo-sponsor':
    'plain logo-sponsor/plain, ink logo-mono/plain, soft logo-mono/plain, rank logo-mono/rank, warm logo-sponsor/warm',
  logo: 'plain logo/plain, ink logo-mono/plain, soft logo-mono/plain, rank logo-mono/rank, warm logo/warm',
  'logo-mono':
    'plain logo-mono/plain, soft logo-mono/plain, accent logo-mono/signal, signal logo-mono/signal, duo logo-mono/signal, rank logo-mono/rank, warm logo-mono/warm',
  tile: 'plain tile/plain, soft tile/plain, accent tile/signal, signal tile/signal, duo tile/signal, rank tile/rank, warm tile/warm',
  stripes:
    'plain stripes/plain, soft stripes/plain, accent stripes/signal, signal stripes/signal, duo stripes/signal, rank stripes/rank, warm stripes/warm',
  prompt:
    'plain prompt/plain, soft prompt/plain, accent prompt/signal, signal prompt/signal, duo prompt/signal, rank prompt/rank, warm prompt/warm',
  pennant:
    'plain pennant/plain, soft pennant/plain, accent pennant/signal, signal pennant/signal, duo pennant/signal, rank pennant/rank, warm pennant/warm',
  plate:
    'plain plaque/plain, soft plaque/plain, accent plaque/accent, duo plaque/accent, rank plaque/accent, warm plaque/warm',
  ringside:
    'plain ringside/plain, soft ringside/plain, accent ringside/accent, duo ringside/accent, rank ringside/rank, warm ringside/warm',
  garrison: 'plain fold/plain, soft fold/plain, accent fold/accent, duo fold/accent, rank fold/rank, warm fold/warm',
  cable: 'plain neon/plain, soft neon/plain, accent neon/accent, duo neon/accent, rank neon/rank, warm neon/warm',
  stencil: 'plain fold/plain, soft fold/plain, accent fold/accent, duo fold/accent, rank fold/rank, warm fold/warm',
  crate: 'plain serif/plain, soft serif/plain, accent serif/accent, duo serif/accent, rank serif/rank, warm serif/warm',
  bagel: 'plain wide/plain, soft wide/plain, accent wide/accent, duo wide/accent, rank wide/rank, warm wide/warm',
  poster: 'plain fold/plain, soft fold/plain, accent fold/accent, duo fold/accent, rank fold/rank, warm fold/warm',
  wide: 'plain wide/plain, soft wide/plain, accent wide/accent, duo wide/accent, rank wide/rank, warm wide/warm',
  pixel:
    'plain prompt/plain, soft prompt/plain, accent prompt/signal, duo prompt/signal, rank prompt/rank, warm prompt/warm',
  serif: 'plain serif/plain, soft serif/plain, accent serif/accent, duo serif/accent, rank serif/rank, warm serif/warm',
  brush: 'plain neon/plain, soft neon/plain, accent neon/accent, duo neon/accent, rank neon/rank, warm neon/warm',
  mono: 'plain prompt/plain, soft prompt/plain, accent prompt/signal, duo prompt/signal, rank prompt/rank, warm prompt/warm',
  crystal: 'accent plaque/accent, plain plaque/plain, rank plaque/accent, warm plaque/warm',
};

describe('a choice saved before the marks changed', () => {
  const pairs = Object.entries(SAVED_BEFORE).flatMap(([mark, line]) =>
    line.split(', ').map((entry) => {
      const [color = '', wanted = ''] = entry.split(' ');
      return [mark, color, wanted] as const;
    }),
  );

  it('covers the 20 marks of the old set with their 123 pairs, and Crystal with 4', () => {
    expect(Object.keys(SAVED_BEFORE)).toHaveLength(21);
    expect(pairs).toHaveLength(127);
  });

  it.each(pairs)('shows %s in %s as %s', (homeMark, homeMarkColor, wanted) => {
    const topBar = normalizeTopBar({ homeMark, homeMarkColor });
    expect(`${topBar.homeMark}/${topBar.homeMarkColor}`).toBe(wanted);
    expect(normalizeTopBar(topBar)).toEqual(topBar);
    expect(colorsOfMark(findHomeMark(topBar.homeMark))).toContain(topBar.homeMarkColor);
  });
});

describe('a person who never chose a mark', () => {
  it('keeps the default of the build, so no change of the list moves them', () => {
    expect(readHomeMark(undefined, undefined)).toEqual({ homeMark: 'default', homeMarkColor: 'plain' });
    expect(readHomeMark('default', 'plain')).toEqual({ homeMark: 'default', homeMarkColor: 'plain' });
    expect(DEFAULT_TOP_BAR).toMatchObject({ homeMark: 'default', homeMarkColor: 'plain' });
    expect(findHomeMark('default')).toMatchObject({ id: 'logo-sponsor', name: 'Original' });
  });

  it('keeps the colour of the default mark, which was a choice', () => {
    expect(readHomeMark('default', 'warm')).toEqual({ homeMark: 'default', homeMarkColor: 'warm' });
    expect(readHomeMark('default', 'rank')).toEqual({ homeMark: 'logo-mono', homeMarkColor: 'rank' });
  });
});

describe('the marks of the picker', () => {
  const names = (saved: string, kept: readonly string[] = []): string[] =>
    marksInPicker(findHomeMark(saved), new Set(kept.map((id) => findHomeMark(id).id))).map(({ name }) => name);

  it('are eleven, the Original first', () => {
    expect(names('default')).toEqual([
      'Original',
      'Logo, one colour',
      'Ringside',
      'Tile',
      'Stripes',
      'Prompt',
      'Pennant',
      'Code',
      'Fold',
      'Neon',
      'Plaque',
    ]);
  });

  it('get one more tile for a saved Wide or Serif', () => {
    expect(names('wide')).toEqual([...names('default'), 'Wide']);
    expect(names('serif')).toEqual([...names('default'), 'Serif']);
    expect(names('tile', ['wide'])).toEqual([...names('default'), 'Wide']);
  });

  it('show the saved form of a mark in the place of the mark', () => {
    const shown = marksInPicker(findHomeMark('code-comment'), new Set()).map(({ id }) => id);
    expect(shown.filter((id) => id.startsWith('code'))).toEqual(['code-comment']);
    expect(shown.indexOf('code-comment')).toBe(7);
    expect(formsOfMark(findHomeMark('code-comment'))).toHaveLength(4);
    expect(formsOfMark(findHomeMark('tile'))).toEqual([]);
  });

  it('start a mark of a material with the accent, and keep a colour that a person chose', () => {
    expect(firstColorOfMark(findHomeMark('fold'), 'plain')).toBe('accent');
    expect(firstColorOfMark(findHomeMark('fold'), 'rank')).toBe('rank');
    expect(firstColorOfMark(findHomeMark('tile'), 'accent')).toBe('signal');
    expect(firstColorOfMark(findHomeMark('plaque'), 'rank')).toBe('accent');
    expect(firstColorOfMark(findHomeMark('logo'), 'accent')).toBe('plain');
  });

  it('take at most four colours each, Sunset always', () => {
    for (const mark of HOME_MARKS) {
      expect(colorsOfMark(mark).length, mark.id).toBeLessThanOrEqual(4);
      expect(colorsOfMark(mark), mark.id).toContain('warm');
    }
  });
});
