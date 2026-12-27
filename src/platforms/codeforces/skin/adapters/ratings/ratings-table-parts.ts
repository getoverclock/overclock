import { el } from '@/core/dom/create-element';
import { flaggedCountryCodes } from '@/platforms/codeforces/ratings/countries';
import { extensionUrl } from '@/platforms/codeforces/ratings/institution-data';
import type { SkinAdapter } from '@/platforms/codeforces/skin/adapters/adapter';
import { columnCell } from '@/platforms/codeforces/table-columns';

import { ordinal } from './place-head';

const onRatings = (url: URL): boolean => url.pathname.startsWith('/ratings');

const FLAG_ATTRIBUTE = 'data-oc-ratings-flag';
const flagCodes = new Set(flaggedCountryCodes());
const nativeFlags = new WeakMap<HTMLElement, string>();

/** The flags of the leaderboard's rows, drawn by the same files as the flags in the lists above it. */
export const ratingsFlags: SkinAdapter = {
  name: 'ratings-flags',
  selector: '.ratingsDatatable img.standings-flag',
  reason: 'The country is only in the address of the bitmap, which a stylesheet cannot turn into another address.',
  looks: 'skinned',
  matches: onRatings,
  adapt(flag) {
    const source = flag.getAttribute('src') ?? '';
    const code = /\/flags-16\/([a-z]{2})\.png/u.exec(source)?.[1]?.toUpperCase();
    if (!code || !flagCodes.has(code)) return;
    nativeFlags.set(flag, source);
    flag.setAttribute('src', extensionUrl(`/flags/${code}.svg`));
    flag.setAttribute(FLAG_ATTRIBUTE, '');
  },
  revert(flag) {
    const source = nativeFlags.get(flag);
    if (source === undefined) return;
    flag.setAttribute('src', source);
    flag.removeAttribute(FLAG_ATTRIBUTE);
    nativeFlags.delete(flag);
  },
};

const PLACE_AMONG_ALL = /^(\s*\d+\s*)(\(\d+\))\s*$/u;
const ALL_RANK_ATTRIBUTE = 'data-oc-ratings-all-rank';
/** On the head cell over the two numbers. */
const TWO_RANKS_ATTRIBUTE = 'data-oc-ratings-two-ranks';
/** On the frame of the Friends page, for a wider first column. */
const TWO_PLACES_ATTRIBUTE = 'data-oc-ratings-two-places';
/** The two brackets together are 0.7 of a digit narrower than two digits. */
const BRACKETS_NARROWER = 0.7;
const nativeRanks = new WeakMap<Text, string>();

const worldPlace = (brackets: string): string => ordinal(Number(brackets.slice(1, -1)));

/**
 * "14 (108)": the place in this list and, in brackets, among everyone. The brackets get a box as wide as the longest of
 * the page, so the places end on one line whatever the number of digits beside them. The Friends page shows both. The
 * list of a place shows its own place, and the world place as the tooltip of the cell.
 */
export const ratingsAllRank: SkinAdapter = {
  name: 'ratings-all-rank',
  selector: '#pageContent .datatable.ratingsDatatable',
  reason: 'Codeforces prints both numbers as one text, which a stylesheet cannot take apart.',
  looks: 'skinned',
  when: 'parsed',
  matches: onRatings,
  adapt(frame) {
    const showsBoth = location.pathname.startsWith('/ratings/friends');
    let longest = 0;
    for (const row of frame.querySelector('table')?.rows ?? []) {
      const cell = columnCell(row, 'place');
      const text = cell?.firstChild;
      const parts = text instanceof Text && !text.nextSibling ? PLACE_AMONG_ALL.exec(text.data) : null;
      if (!(text instanceof Text) || !parts) continue;
      nativeRanks.set(text, text.data);
      text.data = (showsBoth ? parts[1] : parts[1]?.trimEnd()) ?? '';
      text.after(el('span', { [ALL_RANK_ATTRIBUTE]: '', hidden: showsBoth ? null : '' }, parts[2]));
      if (!showsBoth) cell?.setAttribute('title', `${worldPlace(parts[2] ?? '')} in the world`);
      longest = Math.max(longest, parts[2]?.length ?? 0);
    }
    if (longest === 0 || !showsBoth) return;
    frame.style.setProperty('--oc-ratings-all-rank', `${longest - BRACKETS_NARROWER}ch`);
    columnCell(frame.querySelector('tr'), 'place')?.setAttribute(TWO_RANKS_ATTRIBUTE, '');
    frame.setAttribute(TWO_PLACES_ATTRIBUTE, '');
  },
  revert(frame) {
    for (const all of frame.querySelectorAll(`[${ALL_RANK_ATTRIBUTE}]`)) {
      const text = all.previousSibling;
      if (text instanceof Text) text.data = nativeRanks.get(text) ?? text.data;
      if (all.hasAttribute('hidden')) all.parentElement?.removeAttribute('title');
      all.remove();
    }
    frame.style.removeProperty('--oc-ratings-all-rank');
    frame.querySelector(`[${TWO_RANKS_ATTRIBUTE}]`)?.removeAttribute(TWO_RANKS_ATTRIBUTE);
    frame.removeAttribute(TWO_PLACES_ATTRIBUTE);
  },
};
