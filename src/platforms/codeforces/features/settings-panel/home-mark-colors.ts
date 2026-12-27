import { el } from '@/core/dom/create-element';
import { letterColor, symbolColor, wholeMarkColor } from '@/platforms/codeforces/home-marks/paint';
import { choicesOf } from '@/themes/choices';
import { colorsOfMark, formsOfMark, type HomeMark, MARK_COLORS, type MarkColor } from '@/themes/home-marks';

const LETTERS = Array.from({ length: 10 }, (_, index) => index + 1);
const TEXT_INK = 'var(--site-text)';

export const COLORS_HINT = 'The colours follow your theme. A colour that is hard to read in this theme is left out.';

/** A theme where no share of text ink makes a preset readable draws it plain, so the picker does not offer it there. */
export function isLeftOut(color: MarkColor): boolean {
  const ink = getComputedStyle(document.documentElement).getPropertyValue(`--oc-mark-deepen-${color}`);
  return ink.trim() === '100%';
}

/** The colours to choose from for `mark` in the theme of the page. */
export function offeredColors(mark: HomeMark): readonly MarkColor[] {
  const readable = colorsOfMark(mark).filter((color) => !isLeftOut(color));
  return choicesOf(readable.map((id) => ({ id }))).map(({ id }) => id);
}

/** The colours of a preset as one small band: the letters of Ranks and Sunset, else one or two halves. */
function swatch(color: MarkColor): HTMLElement {
  const ink = wholeMarkColor(color) ?? TEXT_INK;
  const letters = LETTERS.map((letter) => letterColor(color, letter) ?? ink);
  const symbol = symbolColor(color);
  const stops = new Set(letters).size > 2 ? letters : [...new Set([...(symbol ? [symbol] : []), ...letters])];
  return el(
    'span',
    { class: 'oc-home-mark-color__swatch', 'data-wide': stops.length > 2 ? '' : null },
    stops.map((stop) => el('i', { style: { background: stop } })),
  );
}

/** What the button of a colour shows: its band and its name. */
export function colorFace(color: MarkColor): readonly (HTMLElement | string)[] {
  return [swatch(color), MARK_COLORS.find(({ id }) => id === color)?.name ?? ''];
}

/** The unseen forms and colours of `mark`, as large as the ones of the picker, for the moment before it is there. */
export function emptyChoices(mark: HomeMark): HTMLElement {
  const forms = formsOfMark(mark);
  const colors = offeredColors(mark);
  const row = (label: string, faces: readonly (readonly (HTMLElement | string)[])[]): readonly HTMLElement[] =>
    faces.length === 0
      ? []
      : [
          el('p', { class: 'oc-home-mark-choices__label' }, `${label} of ${mark.name}`),
          el(
            'div',
            { class: 'oc-home-mark-choices' },
            faces.map((face) => el('span', { class: 'oc-home-mark-choice' }, face)),
          ),
        ];
  return el('div', { class: 'oc-home-mark-choices-room', 'aria-hidden': 'true' }, [
    ...row(
      'Form',
      forms.map(({ form = '' }) => [form]),
    ),
    ...row('Colour', colors.map(colorFace)),
    colors.length > 0 && el('p', { class: 'oc-home-mark-picker__hint' }, COLORS_HINT),
  ]);
}
