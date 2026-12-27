import { el } from '@/core/dom/create-element';
import {
  clampRatio,
  defaultRatio,
  saveSplitRatio,
  showSplitRatio,
  type SplitRatio,
} from '@/platforms/codeforces/problem-layout';

const KEY_STEP = 16;
const KEY_STEP_LARGE = 64;
/** A drag this close to the default place, in pixels, lands on it. */
const SNAP = 12;

/** What a line divides, measured when a drag or a key starts: the part it sizes and the limits CSS holds it to. */
export interface SplitMeasure {
  /** Size in pixels of the part whose share is saved. */
  readonly size: number;
  /** The pixels a share of 1 stands for. */
  readonly total: number;
  readonly min: number;
  readonly max: number;
  /** The default size in pixels, where its content or its neighbour keeps the part under the default share. */
  readonly rest?: number;
}

const withinLimits = (size: number, { min, max }: SplitMeasure): number => Math.min(max, Math.max(min, size));

/** `size` as a share of `total` inside the limits; `null` on the default place. */
export function ratioAt(setting: SplitRatio, size: number, measure: SplitMeasure, snap = SNAP): number | null {
  const rest = measure.rest ?? defaultRatio(setting) * measure.total;
  if (Math.abs(size - rest) <= snap) return null;
  return clampRatio(setting, withinLimits(size, measure) / measure.total);
}

/**
 * The size after a key on a line, or `null` for a key it does not use: 16 px, 64 px with Shift, Home and End for the
 * limits. `grow` and `shrink` are the arrows that move this line.
 */
export function sizeAfterKey(
  key: string,
  shift: boolean,
  { size, min, max }: SplitMeasure,
  [shrink, grow]: readonly [shrink: string, grow: string],
): number | null {
  const step = shift ? KEY_STEP_LARGE : KEY_STEP;
  if (key === grow) return Math.min(max, size + step);
  if (key === shrink) return Math.max(min, size - step);
  if (key === 'Home') return min;
  if (key === 'End') return max;
  return null;
}

/** Where the part that a line sizes lies: left of it, under it or over it. */
const DIRECTIONS = {
  sides: {
    orientation: 'vertical',
    position: (event: PointerEvent) => event.clientX,
    keys: ['ArrowLeft', 'ArrowRight'],
  },
  tests: {
    orientation: 'horizontal',
    position: (event: PointerEvent) => -event.clientY,
    keys: ['ArrowDown', 'ArrowUp'],
  },
  samples: {
    orientation: 'horizontal',
    position: (event: PointerEvent) => event.clientY,
    keys: ['ArrowUp', 'ArrowDown'],
  },
} as const;

export interface SplitLineOptions {
  readonly setting: SplitRatio;
  /**
   * `sides`: between the statement and the work side. `tests`: between the code box and the tests panel. `samples`:
   * between the samples and the code box.
   */
  readonly kind: keyof typeof DIRECTIONS;
  readonly label: string;
  readonly measure: () => SplitMeasure;
  /** The parts whose size changes what `measure` gives. */
  readonly follows: readonly Element[];
}

/** A line between two parts of a split: drag, arrow keys, and a double click or Enter for the default place. */
export function splitLine({ setting, kind, label, measure, follows }: SplitLineOptions): HTMLElement {
  const { orientation, position, keys } = DIRECTIONS[kind];
  const tag = el('span', { class: 'oc-split-line__tag', hidden: true }, `${defaultRatio(setting) * 100}%`);
  const line = el(
    'div',
    {
      class: `oc oc-split-line oc-split-line--${kind}`,
      role: 'separator',
      tabindex: '0',
      'aria-orientation': orientation,
      'aria-label': label,
      title: 'Drag to resize. Double click to reset.',
    },
    tag,
  );
  const say = (): void => {
    const { size, total, min, max } = measure();
    if (!total) return;
    const percent = (pixels: number): string => String(Math.round((pixels / total) * 100));
    line.setAttribute('aria-valuenow', percent(size));
    line.setAttribute('aria-valuemin', percent(min));
    line.setAttribute('aria-valuemax', percent(max));
  };
  const save = (ratio: number | null): void => {
    saveSplitRatio(setting, ratio);
    say();
  };

  let frame = 0;
  let drag: { from: number; start: SplitMeasure; ratio: number | null; moved: boolean } | null = null;
  line.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    line.setPointerCapture(event.pointerId);
    drag = { from: position(event), start: measure(), ratio: null, moved: false };
    document.documentElement.style.userSelect = 'none';
  });
  line.addEventListener('pointermove', (event) => {
    if (!drag || position(event) === drag.from) return;
    line.dataset.ocDragging = '';
    const { start } = drag;
    const size = start.size + position(event) - drag.from;
    // A pull against a limit moves nothing, so it must not replace the saved share with the size a short part has here.
    if (!drag.moved && withinLimits(size, start) === start.size) return;
    drag.moved = true;
    drag.ratio = ratioAt(setting, size, start);
    const { ratio } = drag;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      showSplitRatio(setting, ratio);
      tag.hidden = ratio !== null || start.rest !== undefined;
    });
  });
  const endDrag = (): void => {
    if (!drag) return;
    const { moved, ratio } = drag;
    drag = null;
    cancelAnimationFrame(frame);
    delete line.dataset.ocDragging;
    tag.hidden = true;
    document.documentElement.style.removeProperty('user-select');
    if (moved) save(ratio);
  };
  line.addEventListener('pointerup', endDrag);
  line.addEventListener('pointercancel', endDrag);
  line.addEventListener('dblclick', () => {
    save(null);
  });
  line.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      save(null);
      return;
    }
    const now = measure();
    const size = sizeAfterKey(event.key, event.shiftKey, now, keys);
    if (size === null) return;
    event.preventDefault();
    if (size === now.size) return;
    // No pull to the default place: a step of 16 px has to leave it.
    save(ratioAt(setting, size, now, 0.5));
  });
  line.addEventListener('focus', say);
  // A screen reader reads the value without focus. The observer answers after the layout, when sizes cost nothing.
  const sizes = new ResizeObserver(() => {
    if (line.getClientRects().length) say();
  });
  for (const part of [line, ...follows]) sizes.observe(part);
  return line;
}
