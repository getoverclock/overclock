import { type Children, svg } from '@/core/dom/create-element';

import type { ActivityLook, ActivityRange } from './looks';

/** A place in a drawing under the pointer: what the tooltip says, and the outline drawn around it. */
export interface Place {
  readonly text: string;
  readonly outline: string;
}

/** A look drawn for one width. */
export interface Drawing {
  readonly height: number;
  readonly children: Children;
  /** The active days that have a mark. */
  readonly active: number;
  /** The day, run or stretch at a point of the drawing. */
  at(x: number, y: number): Place | null;
}

/** Under this width a year stands in two rows of half a year each. */
const PHONE_WIDTH = 560;
export const isNarrow = (width: number): boolean => width < PHONE_WIDTH;

interface Shown {
  readonly range: ActivityRange;
  readonly width: number;
  readonly drawing: Drawing;
  readonly outline: SVGPathElement;
}

/** A look drawn as one picture for the width of the page, and drawn again when that width changes. */
export function svgLook({
  draw,
  ...rest
}: Omit<ActivityLook, 'draw' | 'fit' | 'at'> & {
  readonly draw: (range: ActivityRange, width: number) => Drawing;
}): ActivityLook {
  const shown = new WeakMap<HTMLElement, Shown>();
  const drawIn = (host: HTMLElement, range: ActivityRange): void => {
    const width = host.clientWidth;
    if (!width) return;
    const drawing = draw(range, width);
    const outline = svg('path', { class: 'oc-activity-outline', d: '' });
    host.replaceChildren(
      svg('svg', { class: 'oc-activity-drawing', width, height: drawing.height, 'data-active-drawn': drawing.active }, [
        drawing.children,
        outline,
      ]),
    );
    shown.set(host, { range, width, drawing, outline });
  };
  /** A section that is switched off has no width; it is drawn once it shows. */
  const waiting = new WeakMap<HTMLElement, ActivityRange>();
  return {
    ...rest,
    draw(host, range) {
      waiting.set(host, range);
      drawIn(host, range);
    },
    fit(host) {
      const range = waiting.get(host);
      if (range && host.clientWidth !== shown.get(host)?.width) drawIn(host, range);
    },
    at(host, { clientX, clientY }) {
      const now = shown.get(host);
      const picture = host.firstElementChild;
      if (!now || !picture) return null;
      const box = picture.getBoundingClientRect();
      const place = now.drawing.at(clientX - box.left, clientY - box.top);
      now.outline.setAttribute('d', place?.outline ?? '');
      if (!place) return null;
      now.outline.setAttribute('data-tip', place.text);
      return now.outline;
    },
  };
}
