import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { findBarStyle } from '@/themes/bar-styles';
import { colorOfMark, findHomeMark, type HomeMarkId, type MarkColor } from '@/themes/home-marks';
import { DEFAULT_HOME_MARK } from '@/themes/home-marks-of-build';

import { DEFAULT_FULL_FORM, DEFAULT_SHORT_FORM } from './default-drawing';

/** The size of a mark: for a bar under 36 px, up to 54 px and above. */
export type HomeMarkForm = 's' | 'm' | 'l';

/**
 * One file of `drawings/`: the markup for a bar of 36 to 54 px, which the other sizes scale, and the short form for a
 * narrow bar. The letters and the symbol are still to be painted.
 */
export type HomeMarkForms = Readonly<Record<'m' | 'short', string>>;

export interface HomeMarkRequest {
  readonly mark: HomeMarkId;
  readonly color: MarkColor;
  readonly form: HomeMarkForm;
}

/** A finished mark: the markup of its full and its short form with the colours of a preset written into it. */
export interface HomeMarkDrawing extends HomeMarkRequest {
  /** The colour of the whole mark, or null for the text ink. */
  readonly ink: string | null;
  readonly full: string;
  readonly short: string;
}

export const DRAW_MESSAGE = 'oc-home-mark-draw';
export const LIST_MESSAGE = 'oc-home-mark-list';

export interface HomeMarkMessage extends Partial<HomeMarkRequest> {
  readonly type?: string;
  /** For {@link LIST_MESSAGE}: the marks whose forms the picker needs now. */
  readonly marks?: readonly string[];
}

export function formForHeight(barHeight: number): HomeMarkForm {
  return barHeight < 36 ? 's' : barHeight <= 54 ? 'm' : 'l';
}

/** The mark that `<html>` names, in the size of its bar style; null while Overclock's bar is not drawn. */
export function homeMarkOfPage(): HomeMarkRequest | null {
  const { ocBar, ocBarMark, ocBarMarkColor } = document.documentElement.dataset;
  if (ocBarMark === undefined) return null;
  const mark = findHomeMark(ocBarMark);
  return { mark: mark.id, color: colorOfMark(mark, ocBarMarkColor), form: formForHeight(findBarStyle(ocBar).height) };
}

export function isDrawingOf(drawing: HomeMarkRequest | null, wanted: HomeMarkRequest): boolean {
  return drawing?.mark === wanted.mark && drawing.color === wanted.color && drawing.form === wanted.form;
}

/** The drawing that the content script holds, if it is the wanted one. */
export function builtInDrawing(wanted: HomeMarkRequest): HomeMarkDrawing | null {
  const drawing: HomeMarkDrawing = {
    mark: findHomeMark(DEFAULT_HOME_MARK).id,
    color: 'plain',
    form: 'm',
    ink: null,
    full: DEFAULT_FULL_FORM,
    short: DEFAULT_SHORT_FORM,
  };
  return isDrawingOf(drawing, wanted) ? drawing : null;
}

/** The finished mark that the background worker kept for the first frame of the next page. */
export async function readKeptDrawing(): Promise<HomeMarkDrawing | null> {
  const key = STORAGE_KEYS.homeMarkDrawing;
  const stored = await browser.storage.local.get<Record<string, HomeMarkDrawing | undefined>>(key);
  return stored[key] ?? null;
}

/** Asks the background worker to draw a mark and to keep it; null when it cannot. */
export async function requestDrawing(wanted: HomeMarkRequest): Promise<HomeMarkDrawing | null> {
  return await browser.runtime.sendMessage<HomeMarkMessage, HomeMarkDrawing | null>({ type: DRAW_MESSAGE, ...wanted });
}

let idCount = 0;

/** Gives the masks and the gradients inside `root` ids of their own: the bar and the picker can show the same mark. */
function separateIds(root: Element): void {
  const own = String(++idCount);
  for (const node of root.querySelectorAll('[id]')) {
    const { id } = node;
    node.id = `${id.replace(/-\d+$/, '')}-${own}`;
    for (const name of ['mask', 'fill'])
      for (const user of root.querySelectorAll(`[${name}="url(#${id})"]`)) user.setAttribute(name, `url(#${node.id})`);
  }
}

function markBody(html: string, className: string): HTMLElement {
  const body = el('span', { class: className });
  body.append(...new DOMParser().parseFromString(html, 'text/html').body.childNodes);
  separateIds(body);
  return body;
}

/** The mark as an element: both forms, of which the width and the style of the bar show one. */
export function homeMarkElement({ mark, ink, full, short }: Omit<HomeMarkDrawing, 'color' | 'form'>): HTMLElement {
  return el(
    'span',
    {
      class: 'oc-home-mark',
      'data-oc-home-mark': mark,
      'aria-hidden': 'true',
      style: ink ? { '--oc-home-mark-ink': ink } : null,
    },
    [markBody(full, 'oc-home-mark__full'), markBody(short, 'oc-home-mark__short')],
  );
}

/** A copy of a drawn mark for a preview of the bar. */
export function copyOfMark(drawn: Element): Element {
  const copy = drawn.cloneNode(true) as Element;
  for (const body of copy.children) separateIds(body);
  return copy;
}
