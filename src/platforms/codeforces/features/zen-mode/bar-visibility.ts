/** The bar shows this long after a toggle, then hides while the user reads. */
export const BAR_SHOWN_AT_START_MS = 2000;
/** The bar hides this long after the pointer leaves the top edge. */
export const BAR_HIDE_DELAY_MS = 800;
/** The pointer brings the bar back within this distance of the top of the window. */
export const BAR_REVEAL_EDGE_PX = 56;

/** Why the bar must stay on screen whatever the pointer does; `load` lasts until the first input after a page load. */
export type BarHold = 'focus' | 'popover' | 'load';

/** When the Zen bar is on screen. `onChange` runs only when visibility flips. */
export interface BarVisibility {
  readonly visible: boolean;
  /** After a toggle: shown now, hidden after {@link BAR_SHOWN_AT_START_MS} unless a hold keeps it. */
  showAtStart(): void;
  /** The pointer moved to `y` pixels from the top of the window. */
  pointerAt(y: number): void;
  hold(reason: BarHold, held: boolean): void;
  /** Off: the bar stays on screen. */
  setHidesWhileReading(hides: boolean): void;
}

export function barVisibility(hidesWhileReading: boolean, onChange: (visible: boolean) => void): BarVisibility {
  let visible = true;
  let hides = hidesWhileReading;
  let pointerAtEdge = false;
  const holds = new Set<BarHold>();
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  const mustShow = (): boolean => !hides || pointerAtEdge || holds.size > 0;
  const setVisible = (next: boolean): void => {
    if (visible === next) return;
    visible = next;
    onChange(next);
  };
  const hideAfter = (ms: number): void => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      hideTimer = undefined;
      if (!mustShow()) setVisible(false);
    }, ms);
  };
  const settle = (): void => {
    if (mustShow()) {
      clearTimeout(hideTimer);
      hideTimer = undefined;
      setVisible(true);
    } else if (visible && hideTimer === undefined) hideAfter(BAR_HIDE_DELAY_MS);
  };

  return {
    get visible() {
      return visible;
    },
    showAtStart() {
      setVisible(true);
      if (!mustShow()) hideAfter(BAR_SHOWN_AT_START_MS);
    },
    pointerAt(y) {
      const atEdge = y <= BAR_REVEAL_EDGE_PX;
      if (atEdge === pointerAtEdge) return;
      pointerAtEdge = atEdge;
      settle();
    },
    hold(reason, held) {
      if (held === holds.has(reason)) return;
      if (held) holds.add(reason);
      else holds.delete(reason);
      settle();
    },
    setHidesWhileReading(next) {
      hides = next;
      settle();
    },
  };
}
