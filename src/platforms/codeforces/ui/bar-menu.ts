import { el } from '@/core/dom/create-element';

const VIEWPORT_MARGIN_PX = 8;
/** Letters typed within this time are one word. */
const TYPE_AHEAD_MS = 700;

type Align = 'start' | 'end';

type Trigger = HTMLElement | (() => HTMLElement);
const triggerNow = (trigger: Trigger): HTMLElement => (typeof trigger === 'function' ? trigger() : trigger);

/**
 * Puts an open layer one gap (its own margin, `--oc-layer-gap`) under the bar that holds `trigger`, so every layer of
 * the bar starts on one line whatever the height of its trigger is. A bar that stands on its side gets the layer
 * beside it, and a trigger outside the bar gets it under itself, or over itself where there is more room.
 */
function placeLayer(layer: HTMLElement, trigger: HTMLElement, align: Align): void {
  const box = trigger.getBoundingClientRect();
  const bar = trigger.closest<HTMLElement>('header.oc-bar');
  const barBox = bar?.getBoundingClientRect() ?? box;
  const beside = bar !== null && getComputedStyle(bar).flexDirection.startsWith('column');
  const gap = Number.parseFloat(getComputedStyle(layer).marginTop) || 0;
  layer.style.removeProperty('--oc-barmenu-room');
  const width = layer.offsetWidth;
  const height = layer.offsetHeight;
  const wanted = align === 'end' ? box.right - width : box.left;
  const left = beside ? barBox.right + gap : wanted;
  const lowest = window.innerHeight - height - gap - VIEWPORT_MARGIN_PX;
  const roomOver = box.top - gap - VIEWPORT_MARGIN_PX;
  const isOver = bar === null && barBox.bottom > lowest && roomOver > lowest + height - barBox.bottom;
  const under = isOver ? box.top - 2 * gap - Math.min(height, roomOver) : barBox.bottom;
  const top = beside ? Math.max(VIEWPORT_MARGIN_PX, Math.min(box.top, lowest)) - gap : under;
  const farthest = window.innerWidth - width - VIEWPORT_MARGIN_PX;
  layer.style.left = `${String(Math.round(Math.max(VIEWPORT_MARGIN_PX, Math.min(left, farthest))))}px`;
  layer.style.top = `${String(Math.round(top))}px`;
  const room = isOver ? roomOver : window.innerHeight - Math.round(top) - gap - VIEWPORT_MARGIN_PX;
  if (!beside) layer.style.setProperty('--oc-barmenu-room', `${String(room)}px`);
}

/** Keeps an open layer true to its trigger: it closes when the window or the page moves the trigger away. */
function closeWhenMoved(layer: HTMLElement, trigger: HTMLElement): () => void {
  const top = trigger.getBoundingClientRect().top;
  const onResize = (): void => {
    layer.hidePopover();
  };
  const onScroll = (event: Event): void => {
    if (event.target !== document) return;
    if (Math.abs(trigger.getBoundingClientRect().top - top) > 1) layer.hidePopover();
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onScroll, { passive: true });
  return () => {
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll);
  };
}

export interface BarLayerOptions {
  /** A function where one layer serves many triggers. */
  readonly trigger: Trigger;
  readonly align: Align;
  /** What takes the focus when the layer opens. */
  readonly focus?: () => HTMLElement | null | undefined;
  readonly onClosed?: () => void;
  readonly signal?: AbortSignal;
}

/**
 * Makes `layer` a layer of the bar: a popover, so Escape, a click outside and the next layer that opens close it and
 * focus returns to where it was, placed and drawn (`oc-barmenu`) like every other layer of the bar. The caller, or a
 * trigger from `attachBarLayer`, opens it.
 */
export function makeBarLayer(layer: HTMLElement, options: BarLayerOptions): void {
  const { trigger, align, focus, onClosed, signal } = options;
  const listen = signal ? { signal } : {};
  layer.classList.add('oc-barmenu');
  layer.setAttribute('popover', 'auto');
  let stopWatching: (() => void) | null = null;
  layer.addEventListener(
    'toggle',
    (event) => {
      if (event.target !== layer) return;
      stopWatching?.();
      stopWatching = null;
      if (event.newState !== 'open') {
        onClosed?.();
        return;
      }
      placeLayer(layer, triggerNow(trigger), align);
      stopWatching = closeWhenMoved(layer, triggerNow(trigger));
      focus?.()?.focus({ preventScroll: true });
    },
    listen,
  );
}

/** Gives a button a layer of the bar that it opens and closes. */
export function attachBarLayer(
  trigger: HTMLButtonElement,
  layer: HTMLElement,
  popup: 'menu' | 'dialog',
  options: Omit<BarLayerOptions, 'trigger'>,
): void {
  trigger.setAttribute('aria-haspopup', popup);
  trigger.setAttribute('aria-expanded', 'false');
  makeBarLayer(layer, { ...options, trigger });
  trigger.popoverTargetElement = layer;
  trigger.after(layer);
  layer.addEventListener(
    'toggle',
    (event) => {
      trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
    },
    options.signal ? { signal: options.signal } : {},
  );
}

/**
 * Gives `trigger` a menu of the bar. `fill` runs each time the menu opens and returns its rows. The arrow keys, Home,
 * End and typed letters move between rows that carry `role="menuitem"`.
 */
export function attachBarMenu(
  trigger: HTMLButtonElement,
  fill: (close: () => void) => readonly Node[],
  align: Align = 'start',
): HTMLElement {
  const menu = el('div', { role: 'menu' });
  const close = (): void => {
    menu.hidePopover();
  };
  menu.addEventListener('beforetoggle', (event) => {
    if (event.newState === 'open') menu.replaceChildren(...fill(close));
  });
  attachBarLayer(trigger, menu, 'menu', {
    align,
    focus: () =>
      menu.querySelector<HTMLElement>('[role="menuitem"][aria-current="page"]') ??
      menu.querySelector<HTMLElement>('[role="menuitem"]'),
  });
  menu.addEventListener('keydown', (event) => {
    moveFocusAmongMenuRows(menu, event);
  });
  // A link to a view of this page loads nothing, so the menu has to go by itself.
  menu.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a[href^="#"]')) close();
  });
  return menu;
}

let typed = '';
let typedAt = 0;

/** The row a typed letter leads to: the next one that starts with the letters typed so far, wrapping at the end. */
function rowForTypedLetter(rows: readonly HTMLElement[], at: number, event: KeyboardEvent): number {
  typed = event.timeStamp - typedAt < TYPE_AHEAD_MS ? typed + event.key.toLowerCase() : event.key.toLowerCase();
  typedAt = event.timeStamp;
  // The same letter again steps through the rows that start with it.
  const letter = typed.charAt(0);
  const repeated = typed === letter.repeat(typed.length);
  const wanted = repeated ? letter : typed;
  const first = repeated ? at + 1 : Math.max(at, 0);
  for (let step = 0; step < rows.length; step++) {
    const index = (first + step) % rows.length;
    if (rows[index]?.textContent.trim().toLowerCase().startsWith(wanted)) return index;
  }
  return -1;
}

/**
 * The arrow keys, Home and End move focus between the `role="menuitem"` rows of `menu`, wrapping at the ends, and
 * typed letters move it to the row that starts with them.
 */
export function moveFocusAmongMenuRows(menu: HTMLElement, event: KeyboardEvent): void {
  const rows = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  if (/^[\p{L}\p{N}]$/u.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
    // Overclock's page shortcuts are single letters; inside a menu a letter belongs to the menu.
    event.stopPropagation();
    rows[rowForTypedLetter(rows, at, event)]?.focus();
    return;
  }
  const to = {
    ArrowDown: (at + 1) % rows.length,
    ArrowUp: (at - 1 + rows.length) % rows.length,
    Home: 0,
    End: rows.length - 1,
  }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  rows[to]?.focus();
}
