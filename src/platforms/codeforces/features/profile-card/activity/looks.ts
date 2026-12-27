import { type Children, el } from '@/core/dom/create-element';
import type { ActivityLookId } from '@/platforms/codeforces/profile-layout';

import { drawHeatmap, fitHeatmap } from '../activity-heatmap';
import { crosses, fourBits, knitted, moons } from './cell-looks';
import { boxPath, markOf, path, PREVIEW, previewOf, sampleLevels } from './drawing';
import { abacus, meadow, segmentTree } from './view-looks';

/** The days on the page: every date with activity and its level 1 to 4, the first and last day in view, and today. */
export interface ActivityRange {
  readonly days: ReadonlyMap<string, number>;
  readonly from: Date;
  readonly to: Date;
  readonly today: Date;
}

/** One way to draw the activity. */
export interface ActivityLook {
  draw(host: HTMLElement, range: ActivityRange): void;
  /** Follows a new width of the page. */
  fit(host: HTMLElement): void;
  /** The element with the tooltip for what is under the pointer. */
  at(host: HTMLElement, pointer: { readonly clientX: number; readonly clientY: number }): Element | null;
  /** What stands under the grid at its right end. */
  key(): Children;
  /** The drawing on the button beside the year list. */
  mark(): Element;
  preview(): Element;
}

const LEVELS = [0, 1, 2, 3, 4];

const boxes: ActivityLook = {
  draw(host, range) {
    drawHeatmap(host, range);
    fitHeatmap(host);
  },
  fit: fitHeatmap,
  at: (_, { clientX, clientY }) => document.elementFromPoint(clientX, clientY)?.closest('[data-tip]') ?? null,
  key: () => ['Less', LEVELS.map((level) => el('i', { 'data-level': String(level) })), 'More'],
  mark: () =>
    markOf(
      [2, 4, 4, 3].map((level, at) =>
        path(`oc-activity-fill-${String(level)}`, boxPath((at % 2) * 7.5, at > 1 ? 7.5 : 0, 6.5, 6.5, 1.5)),
      ),
    ),
  preview() {
    const pitch = 8.6;
    const columns = 16;
    const levels = sampleLevels(columns * 7);
    const cell = (day: number): string => {
      const x = (PREVIEW.width - columns * pitch) / 2 + 0.6 + Math.floor(day / 7) * pitch;
      return boxPath(x, 2.2 + (day % 7) * pitch, pitch - 1.4, pitch - 1.4, 1.4);
    };
    return previewOf(
      LEVELS.map((level) =>
        path(`oc-activity-fill-${String(level)}`, levels.map((one, day) => (one === level ? cell(day) : '')).join('')),
      ),
    );
  },
};

export const ACTIVITY_LOOK_TABLE: Readonly<Record<ActivityLookId, ActivityLook>> = {
  boxes,
  crosses,
  knitted,
  moons,
  bits: fourBits,
  meadow,
  segments: segmentTree,
  abacus,
};
