/**
 * What a page that starts at My practice paints first: the title, the filters, the cards of the first days and the boxes
 * beside the log, where the view draws them a moment later. It is part of the content script, so it does not wait for the view's
 * own script.
 */
import { el } from '@/core/dom/create-element';
import type { PracticeUi } from '@/platforms/codeforces/practice/practice-sources';

import type { Filter } from './timeline';

export const FILTERS: readonly (readonly [Filter, string])[] = [
  ['all', 'All'],
  ['contests', 'Contests'],
  ['problems', 'Problems'],
  ['open', 'Left open'],
];

/** On `html` as while the view is open: the page does not scroll and the site bar is above the cover. */
const OPEN_CLASS = 'oc-view-open';
/** On `html` until the view is open: nothing of the page under the cover is painted. */
const STARTING_CLASS = 'oc-view-starting';
const SCROLLBAR_WIDTH = '--oc-view-scrollbar';

const bone = (className: string): HTMLElement => el('span', { class: `oc-skeleton ${className}` });

/** The filters as they look, with nothing to press yet. */
export const filterShape = (pressed: Filter): HTMLElement =>
  el(
    'div',
    { class: 'oc-segmented oc-segmented--sm', inert: true },
    FILTERS.map(([value, label]) =>
      el('button', { type: 'button', 'aria-pressed': (value === pressed).toString() }, label),
    ),
  );

function drawFrame(cover: HTMLElement, { filter, frame }: PracticeUi): void {
  const coversWindow = frame ? frame.coversWindow : !document.documentElement.hasAttribute('data-oc-theme');
  const title = el('div', { class: 'oc-practice__h1' }, 'My practice');
  const box = (height: number): HTMLElement =>
    el('div', { class: 'oc-practice__card', style: { height: `${height.toString()}px` } });
  const button = (): HTMLElement => el('span', { class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm' });
  const at = (top: number): Record<string, string> => ({ top: `${top.toString()}px` });
  const days = [
    ...(frame?.heads ?? []).map((top) =>
      el('div', { class: 'oc-practice__day-head', style: at(top) }, bone('oc-practice__day-bone')),
    ),
    ...(frame?.cards ?? []).map(([top, height]) =>
      el('div', { class: 'oc-practice__card', style: { ...at(top), height: `${height.toString()}px` } }),
    ),
  ];
  const hasAside = frame !== undefined && frame.open + frame.links > 0;
  if (frame) {
    cover.style.setProperty('--oc-practice-top', `${frame.top.toString()}px`);
    cover.style.setProperty('--oc-practice-band', `${frame.band.toString()}px`);
  }
  cover.replaceChildren(
    ...(coversWindow ? [el('div', { class: 'oc-practice__window-bar' }, title)] : []),
    el('div', { class: 'oc-practice__page' }, [
      el('div', { class: 'oc-practice__head' }, [
        el('div', { class: 'oc-practice__head-text' }, [
          !coversWindow && title,
          el('p', { class: 'oc-practice__sentence' }, bone('oc-practice__sentence-bone')),
        ]),
        el('div', { class: 'oc-practice__head-tools' }, [
          el('div', { class: 'oc-practice__weeks' }, frame?.strip ? bone('oc-practice__weeks-bone') : null),
          el('div', { class: 'oc-practice__head-buttons' }, [
            button(),
            !coversWindow &&
              el('span', { class: 'oc-practice__window-close' }, [el('kbd', { class: 'oc-kbd' }, 'Esc'), button()]),
          ]),
        ]),
      ]),
      el('div', { class: 'oc-practice__columns', 'data-single': hasAside ? null : '' }, [
        el('div', { class: 'oc-practice__log' }, [
          el('div', { class: 'oc-practice__tools' }, filterShape(filter)),
          ...days,
        ]),
        hasAside &&
          el('div', { class: 'oc-practice__aside' }, [
            frame.open > 0 &&
              el('section', {}, [
                el('div', { class: 'oc-practice__aside-head' }, el('h2', {}, 'Left open')),
                box(frame.open),
              ]),
            frame.links > 0 && box(frame.links),
          ]),
      ]),
    ]),
  );
  const scrollbar = cover.offsetWidth - cover.clientWidth;
  document.documentElement.style.setProperty(SCROLLBAR_WIDTH, `${scrollbar.toString()}px`);
}

let cover: HTMLElement | null = null;

/** Covers a page that starts at the view before its first paint; the frame follows as soon as its sizes are read. */
export function coverWhileLoading(readUi: () => Promise<PracticeUi>): void {
  const element = el('div', { class: 'oc oc-practice oc-practice-cover', 'aria-hidden': 'true' });
  cover = element;
  document.documentElement.classList.add(OPEN_CLASS, STARTING_CLASS);
  document.documentElement.append(element);
  void readUi().then(
    (ui) => {
      if (cover === element) drawFrame(element, ui);
    },
    () => undefined,
  );
}

/** Takes the cover away: the view is open, or did not open and the page shows as it is. */
export function removeCover(isViewOpen: boolean): void {
  if (!cover) return;
  cover.remove();
  cover = null;
  document.documentElement.classList.remove(STARTING_CLASS);
  if (isViewOpen) return;
  document.documentElement.classList.remove(OPEN_CLASS);
  document.documentElement.style.removeProperty(SCROLLBAR_WIDTH);
}
