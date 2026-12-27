import { byUser } from '@/core/dom/user-gesture';

/** A press becomes a drag after this many pixels, so a plain click on a handle moves nothing. */
const LIFT_DISTANCE_PX = 4;
/** The list scrolls while the pointer is this close to its top or bottom edge. */
const SCROLL_EDGE_PX = 40;
const SCROLL_STEP_PX = 10;

/** Rows that move as one: a section, and the section that hangs on it. */
type Block = readonly HTMLElement[];

export interface RowDragOptions {
  /** The positioned list that holds the rows. */
  readonly list: HTMLElement;
  /** The box that scrolls the list. */
  readonly scroller: HTMLElement;
  /** Matches the handle a drag starts on. */
  readonly handle: string;
  /** The movable blocks from top to bottom, one below the other. */
  readonly blocks: () => readonly Block[];
  readonly lifted: (row: HTMLElement) => void;
  /** Called on release with the block's new index. The rows keep their dragged places until `settle` runs. */
  readonly dropped: (row: HTMLElement, index: number, settle: () => void) => void;
  readonly cancelled: (settle: () => void) => void;
}

export interface RowDrag {
  /** Puts a dragged row back. Returns false when none is dragged. */
  cancel(): boolean;
}

interface Drag {
  readonly pointerId: number;
  readonly startY: number;
  readonly startScroll: number;
  readonly blocks: readonly { readonly rows: Block; readonly top: number; readonly bottom: number }[];
  readonly from: number;
  readonly gap: number;
  pointerY: number;
  to: number;
}

const blockTop = (block: Block): number => block[0]?.offsetTop ?? 0;
const blockBottom = (block: Block): number => {
  const last = block.at(-1);
  return last ? last.offsetTop + last.offsetHeight : 0;
};

/**
 * Runs `change` on the rows of `list`, then slides every row from where it was on screen to its new place. The CSS
 * transition of the row gives the time, so with reduced motion the rows are at their places at once.
 */
export function slideRows(list: HTMLElement, change: () => void): void {
  const rows = (): HTMLElement[] => [...list.children].filter((child) => child instanceof HTMLElement);
  const before = new Map(rows().map((row) => [row, row.getBoundingClientRect().top]));
  change();
  const after = rows();
  for (const row of after) {
    row.style.transition = 'none';
    row.style.transform = '';
  }
  const offsets = after.map((row) => (before.get(row) ?? NaN) - row.getBoundingClientRect().top);
  for (const [index, row] of after.entries()) {
    const offset = offsets[index];
    if (offset) row.style.transform = `translateY(${String(offset)}px)`;
  }
  // Measuring makes the browser take the start position, or it would see no change to move over.
  list.getBoundingClientRect();
  for (const row of after) {
    row.style.transition = '';
    row.style.transform = '';
  }
}

/**
 * Lets the user drag the rows of a list by their handles. The dragged block follows the pointer, and the others make
 * room where it will land. Nothing in the document moves before the release.
 */
export function dragRows(options: RowDragOptions): RowDrag {
  const { list, scroller } = options;
  let press: { readonly event: PointerEvent; readonly row: HTMLElement } | null = null;
  let drag: Drag | null = null;

  const lift = (event: PointerEvent, row: HTMLElement): void => {
    const blocks = options.blocks().map((rows) => ({ rows, top: blockTop(rows), bottom: blockBottom(rows) }));
    const from = blocks.findIndex(({ rows }) => rows.includes(row));
    const [first, second] = blocks;
    if (from < 0 || !first) return;
    drag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScroll: scroller.scrollTop,
      blocks,
      from,
      gap: second ? second.top - first.bottom : 0,
      pointerY: event.clientY,
      to: from,
    };
    list.setAttribute('data-dragging', '');
    list.setPointerCapture(event.pointerId);
    options.lifted(row);
    requestAnimationFrame(scrollAtEdge);
  };

  /** Follows the pointer and makes room at the place where the block would land. */
  const follow = (): void => {
    const own = drag?.blocks[drag.from];
    const first = drag?.blocks[0];
    const last = drag?.blocks.at(-1);
    if (!drag || !own || !first || !last) return;
    const { blocks, from, gap } = drag;
    const wanted = drag.pointerY - drag.startY + scroller.scrollTop - drag.startScroll;
    const by = Math.max(first.top - own.top, Math.min(wanted, last.bottom - own.bottom));
    const before = blocks.findIndex(({ top, bottom }, index) => index < from && own.top + by < (top + bottom) / 2);
    const after = blocks.findLastIndex(
      ({ top, bottom }, index) => index > from && own.bottom + by > (top + bottom) / 2,
    );
    drag.to = before >= 0 ? before : after >= 0 ? after : from;
    const room = own.bottom - own.top + gap;
    for (const [index, { rows }] of blocks.entries()) {
      const shift =
        index === from ? by : index >= drag.to && index < from ? room : index <= drag.to && index > from ? -room : 0;
      for (const row of rows) row.style.transform = shift ? `translateY(${String(shift)}px)` : '';
    }
  };

  const scrollAtEdge = (): void => {
    if (!drag) return;
    const { top, bottom } = scroller.getBoundingClientRect();
    const past =
      Math.min(0, drag.pointerY - top - SCROLL_EDGE_PX) + Math.max(0, drag.pointerY - bottom + SCROLL_EDGE_PX);
    if (past) {
      const at = scroller.scrollTop;
      scroller.scrollTop = at + Math.sign(past) * Math.min(SCROLL_STEP_PX, Math.ceil(Math.abs(past) / 4));
      if (scroller.scrollTop !== at) follow();
    }
    requestAnimationFrame(scrollAtEdge);
  };

  /** Ends the drag and returns what puts the rows back into the flow of the list. */
  const end = (ended: Drag): (() => void) => {
    drag = null;
    list.removeAttribute('data-dragging');
    if (list.hasPointerCapture(ended.pointerId)) list.releasePointerCapture(ended.pointerId);
    return () => {
      for (const { rows } of ended.blocks) for (const row of rows) row.style.transform = '';
    };
  };

  const cancel = (): boolean => {
    press = null;
    if (!drag) return false;
    options.cancelled(end(drag));
    return true;
  };

  list.addEventListener(
    'pointerdown',
    byUser((event) => {
      const target = event.target instanceof Element ? event.target.closest(options.handle) : null;
      const row = target?.closest<HTMLElement>('li');
      if (row && event.isPrimary && event.button === 0) press = { event, row };
    }),
  );
  list.addEventListener(
    'pointermove',
    byUser((event) => {
      // The button came up outside the list, where no event tells.
      if (!event.buttons) press = null;
      if (press && Math.abs(event.clientY - press.event.clientY) >= LIFT_DISTANCE_PX) {
        lift(press.event, press.row);
        press = null;
      }
      if (drag?.pointerId !== event.pointerId) return;
      drag.pointerY = event.clientY;
      follow();
    }),
  );
  list.addEventListener(
    'pointerup',
    byUser(() => {
      press = null;
      const row = drag?.blocks[drag.from]?.rows[0];
      if (!drag || !row) return;
      const { to } = drag;
      options.dropped(row, to, end(drag));
    }),
  );
  list.addEventListener('pointercancel', cancel);
  list.addEventListener('lostpointercapture', cancel);
  return { cancel };
}
