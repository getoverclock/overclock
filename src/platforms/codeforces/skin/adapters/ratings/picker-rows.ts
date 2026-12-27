import { el } from '@/core/dom/create-element';
import { countryCode } from '@/platforms/codeforces/ratings/countries';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';
import type { LocationOption } from '@/platforms/codeforces/ratings/location-options';
import { organizationTile } from '@/platforms/codeforces/ui/organization-tile';

import type { PickerRow } from './location-picker';

const ROW = 36;
/** The height of a row to tap, also the height of an organization row. */
export const TALL_ROW = 44;
const HEADING_ROW = 30;
const NARROW_WINDOW = '(width < 480px)';

const numberFormat = new Intl.NumberFormat('en-US');

export const formatCount = (count: number): string => numberFormat.format(count);
export const formatPeople = (count: number): string => `${formatCount(count)} ${count === 1 ? 'person' : 'people'}`;

const isNarrowWindow = (): boolean => matchMedia(NARROW_WINDOW).matches;

/**
 * The longest group name a row shows whole, in characters. The box of the name is 320 px wide in the open
 * list and 172 px in a window of 360 px; the names that ship take at most 6.8 px per character.
 */
export const GROUP_NAME_CHARS = { wide: 47, narrow: 25 } as const;

/** The name of a group, or its short name where the row has no room for the whole one. */
export const groupNameInRow = (group: { readonly name: string; readonly shortName: string }): string =>
  group.name.length > GROUP_NAME_CHARS[isNarrowWindow() ? 'narrow' : 'wide'] ? group.shortName : group.name;

/** A row of one line: 36 px, 44 px in a narrow window, where a thumb may choose it. */
const placeRowHeight = (): number => (isNarrowWindow() ? TALL_ROW : ROW);

type FlagSize = 'row' | 'small' | 'head';

export function flagByCode(code: string | null, size: FlagSize): HTMLElement | null {
  if (!code) return null;
  return el('img', {
    class: `oc-loc-flag oc-loc-flag--${size}`,
    src: extensionUrl(`/flags/${code}.svg`),
    alt: '',
    loading: 'lazy',
    decoding: 'async',
  });
}

export function countryFlag(country: string, size: FlagSize): HTMLElement | null {
  return flagByCode(countryCode(country), size);
}

/** A count over a track filled by its share of `max`, the largest count of the list; no track without a `max`. */
export function countCell(count: number, max: number): HTMLElement {
  const share = max > 0 ? Math.min(1, Math.sqrt(count / max)) : 0;
  return el('span', { class: 'oc-loc-count', style: { '--oc-loc-share': share.toFixed(3) } }, [
    el('span', { class: 'oc-loc-number' }, formatCount(count)),
    max > 0 ? el('span', { class: 'oc-loc-bar', 'aria-hidden': 'true' }) : null,
  ]);
}

export function ownNote(note: string | undefined): HTMLElement | null {
  return note ? el('span', { class: 'oc-loc-note' }, note) : null;
}

/** The first row, which takes the filter off. It also names the numbers below it. */
export function anyRow(label: string, selected: boolean): PickerRow {
  return {
    key: 'any',
    kind: 'option',
    height: placeRowHeight(),
    value: '',
    selected,
    label,
    render: (row) => {
      row.append(
        el('span', { class: 'oc-loc-name oc-loc-any' }, label),
        el('span', { class: 'oc-loc-unit' }, 'People on Codeforces'),
      );
    },
  };
}

export function headingRow(key: string, text: string): PickerRow {
  return {
    key,
    kind: 'heading',
    height: HEADING_ROW,
    label: text,
    render: (row) => {
      row.textContent = text;
    },
  };
}

/** A heading whose section shows its largest groups only: its button, or Enter on the row, shows the others. */
export function sectionRow(key: string, text: string, total: number, isOpen: boolean): PickerRow {
  const action = isOpen ? 'Show fewer' : `Show all ${total}`;
  return {
    key,
    kind: 'heading',
    height: HEADING_ROW,
    value: null,
    expanded: isOpen,
    label: `${text}, ${action.toLowerCase()}`,
    render: (row) => {
      row.append(el('span', {}, text), el('span', { class: 'oc-loc-show-all' }, action));
    },
  };
}

/** An organization with a few people: no plate, since its letters would repeat from row to row; its name lines up with the others. */
export const smallOrganizationRow = (option: LocationOption, selected: boolean): PickerRow => ({
  ...placeRow(option, 0, selected, null),
  depth: 1,
});

/** A row of one line, with a flag, the tile of an organization, or nothing before its name. */
export function placeRow(
  option: LocationOption,
  max: number,
  selected: boolean,
  lead: 'flag' | 'tile' | null,
  note?: string,
): PickerRow {
  return {
    key: `${note ? 'own' : 'place'}:${option.value}`,
    kind: 'option',
    height: placeRowHeight(),
    value: option.value,
    selected,
    label: `${option.name}, ${formatPeople(option.count)}${note ? `, ${note}` : ''}`,
    render: (row) => {
      if (lead === 'tile') row.append(organizationTile({ name: option.name, institution: null }, 'md'));
      if (lead === 'flag')
        row.append(
          countryFlag(option.value, 'row') ?? el('span', { class: 'oc-loc-flag oc-loc-flag--row oc-loc-flag--none' }),
        );
      row.append(el('span', { class: 'oc-loc-name' }, [option.name, ownNote(note)]), countCell(option.count, max));
    },
  };
}
