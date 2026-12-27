import { onPageEvent } from '@/platforms/codeforces/page-events';
import { showMoreTagsButton, tagLinks } from '@/platforms/codeforces/ui/row-tags-panel';

import type { SkinAdapter } from './adapter';

const SELECTOR = 'table.problems td > div[style*="float: right"]';
const SHOWN_TAGS = 2;
const SHOWN_ATTRIBUTE = 'data-oc-tags-shown';
const CUT_ATTRIBUTE = 'data-oc-tag-cut';
const ROOM_PROPERTY = '--oc-tags-room';
const MORE_LABEL_ROOM = 32;

const waiting = new Set<HTMLElement>();
let frame = 0;
let listensToResize = false;
let drawn: ResizeObserver | undefined;

/** The whole tags that fit, and the room left for the list when not even the first tag fits whole. */
function tagsThatFit(list: HTMLElement, links: readonly HTMLAnchorElement[]): { shown: number; room: number | null } {
  const cell = list.closest('td');
  if (!cell) return { shown: Math.min(links.length, SHOWN_TAGS), room: null };
  const edge = cell.getBoundingClientRect().right - parseFloat(getComputedStyle(cell).paddingRight);
  for (let shown = Math.min(links.length, SHOWN_TAGS); shown > 0; shown--) {
    const room = shown < links.length ? MORE_LABEL_ROOM : 0;
    const last = links[shown - 1];
    if (last && last.getBoundingClientRect().right + room <= edge) return { shown, room: null };
  }
  return { shown: 1, room: Math.max(0, edge - list.getBoundingClientRect().left) };
}

function fitWaitingLists(): void {
  cancelAnimationFrame(frame);
  frame = 0;
  const lists = [...waiting].filter((list) => list.isConnected);
  waiting.clear();
  for (const list of lists) {
    list.removeAttribute(SHOWN_ATTRIBUTE);
    list.removeAttribute(CUT_ATTRIBUTE);
    list.style.removeProperty(ROOM_PROPERTY);
  }
  const fits = lists.flatMap((list) => {
    if (!list.getClientRects().length) {
      fitWhenDrawn(list);
      return [];
    }
    const links = tagLinks(list);
    return { list, links: links.length, ...(links.length ? tagsThatFit(list, links) : { shown: 0, room: null }) };
  });
  for (const { list, links, shown, room } of fits) {
    if (shown < Math.min(links, SHOWN_TAGS)) list.setAttribute(SHOWN_ATTRIBUTE, String(shown));
    showMoreTagsButton(list, links - shown, links);
    if (room === null) continue;
    list.setAttribute(CUT_ATTRIBUTE, '');
    list.style.setProperty(ROOM_PROPERTY, `${room}px`);
  }
}

/**
 * "Hide solved" and the table search hide rows, and a hidden row has no width to fit into. The observer calls when the
 * row is laid out again and before it is painted, so nobody sees the list change.
 */
function fitWhenDrawn(list: HTMLElement): void {
  drawn ??= new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (!target.getClientRects().length) continue;
      drawn?.unobserve(target);
      waiting.add(target as HTMLElement);
    }
    if (waiting.size) fitWaitingLists();
  });
  drawn.observe(list);
}

/** Fits the tags of rows again after their links came back. */
export function fitRowTags(lists: readonly HTMLElement[]): void {
  if (!document.documentElement.hasAttribute('data-oc-ds')) return;
  for (const list of lists) waiting.add(list);
  fitWaitingLists();
}

function fitLater(list: HTMLElement): void {
  waiting.add(list);
  frame ||= requestAnimationFrame(fitWaitingLists);
}

/**
 * Shows the whole tags of a problem row that fit on its line, at most two, and counts the rest on a "+N" button that
 * opens all of them (ui/row-tags-panel.ts). The first tag always shows: when it does not fit whole, the kit cuts it with an ellipsis.
 */
export const problemRowTags: SkinAdapter = {
  name: 'problem-row-tags',
  selector: SELECTOR,
  reason:
    'A stylesheet cannot count elements or tell which tags fit; a problem row shows whole tags, a cut first tag at least, then "+N".',
  looks: 'skinned',
  when: 'parsed',
  adapt(element) {
    fitLater(element);
    if (listensToResize) return;
    listensToResize = true;
    const fitAll = (): void => {
      if (!document.documentElement.hasAttribute('data-oc-ds')) return;
      for (const list of document.querySelectorAll<HTMLElement>(SELECTOR)) fitLater(list);
    };
    window.addEventListener('resize', fitAll);
    // In the frame of the move itself, so the tags are never painted with the room they had before it.
    onPageEvent('oc-columns-changed', () => {
      fitAll();
      fitWaitingLists();
    });
    void document.fonts.ready.then(fitAll);
  },
  revert(element) {
    waiting.delete(element);
    drawn?.unobserve(element);
    showMoreTagsButton(element, 0, 0);
    element.removeAttribute(SHOWN_ATTRIBUTE);
    element.removeAttribute(CUT_ATTRIBUTE);
    element.style.removeProperty(ROOM_PROPERTY);
  },
};
