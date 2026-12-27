import { type Children, svg } from '@/core/dom/create-element';
import { dayKey } from '@/platforms/codeforces/activity-days';

import { dayTip, HEAT_GUTTER, heatmapCellSize, heatmapWeeks, monthLabels } from '../activity-heatmap';
import { boxPath, circlePath, markOf, path, PREVIEW, previewOf, round, sampleLevels, steady } from './drawing';
import type { ActivityLook, ActivityRange } from './looks';
import { isNarrow, svgLook } from './svg-look';

/** The mark of a day in a cell of `size` px at `x`, `y`, as path data. `day` makes marks drawn by hand differ. */
type Mark = (x: number, y: number, size: number, level: number, day: number) => string;

interface Cell {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly date: Date;
}

interface CellStyle {
  readonly mark: Mark;
  /** The classes of the levels 0 to 4 in kit/activity.css. */
  readonly classes: readonly string[];
  /** Drawn under the marks, once for every day. */
  readonly ground?: (cells: readonly Cell[], size: number) => Children;
  readonly buttonMark: () => Children;
}

const MONTH_ROW = 20;
const LABEL_BASELINE = 13;
const WEEKDAYS: readonly (readonly [number, string])[] = [
  [1, 'Mon'],
  [3, 'Wed'],
  [5, 'Fri'],
];
/** A day inside a month, so the paper of a key or a preview has no line of a month. */
const SAMPLE_DATE = new Date(2026, 0, 14);
const NARROW_GUTTER = { left: 32, right: 1 };
const ROW_GAP = 14;

const label = (x: number, y: number, text: string, anchor = 'start'): SVGTextElement =>
  svg('text', { class: 'oc-activity-label', x: round(x), y: round(y), 'text-anchor': anchor }, text);

/** Where every day stands: the cells of the look "Boxes", or on a phone two rows of half a year with larger cells. */
function layout({ from, to }: ActivityRange, width: number) {
  const weeks = heatmapWeeks(from, to);
  const months = monthLabels(weeks);
  const narrow = isNarrow(width);
  const gutter = narrow ? NARROW_GUTTER : HEAT_GUTTER;
  const gridWidth = width - gutter.left - gutter.right;
  const half = Math.ceil(weeks.length / 2);
  const columns = narrow ? half : weeks.length;
  const sizes = heatmapCellSize(gridWidth, columns);
  const pitch = narrow ? gridWidth / columns : sizes.cell + sizes.gap;
  const step = narrow ? pitch : (gridWidth - sizes.cell) / (columns - 1);
  const block = MONTH_ROW + 7 * pitch;
  const place = (column: number): { x: number; top: number } => {
    const row = narrow && column >= half ? 1 : 0;
    return { x: gutter.left + (column - row * half) * step, top: row * (block + ROW_GAP) + MONTH_ROW };
  };
  const cells: Cell[] = [];
  weeks.forEach((week, column) => {
    const { x, top } = place(column);
    week.forEach((date, weekday) => {
      if (date) cells.push({ x, y: top + weekday * pitch, width: step, date });
    });
  });
  const labels = [
    months.map(([column, name]) => {
      const { x, top } = place(column);
      return label(x, top - MONTH_ROW + LABEL_BASELINE, name);
    }),
    (narrow ? [0, half] : [0]).map((column) =>
      WEEKDAYS.map(([weekday, name]) =>
        label(gutter.left - 8, place(column).top + (weekday + 0.5) * pitch + 3, name, 'end'),
      ),
    ),
  ];
  const rows = narrow ? 2 : 1;
  return { cells, labels, pitch, height: rows * block + (rows - 1) * ROW_GAP - (narrow ? 0 : sizes.gap) };
}

function cellLook({ mark, classes, ground, buttonMark }: CellStyle): ActivityLook {
  const marks = (cells: readonly Cell[], levels: readonly number[], size: number): Children => {
    const marksOf = (level: number): string =>
      cells.map(({ x, y }, day) => (levels[day] === level ? mark(x, y, size, level, day) : '')).join('');
    return [ground?.(cells, size), classes.map((name, level) => path(name, marksOf(level)))];
  };
  return svgLook({
    draw(range, width) {
      const { cells, labels, pitch, height } = layout(range, width);
      const levels = cells.map(({ date }) => range.days.get(dayKey(date)) ?? 0);
      return {
        height: Math.ceil(height),
        children: [labels, marks(cells, levels, pitch)],
        active: levels.filter(Boolean).length,
        at(x, y) {
          const day = cells.findIndex(
            (cell) => x >= cell.x && x < cell.x + cell.width && y >= cell.y && y < cell.y + pitch,
          );
          const cell = cells[day];
          if (!cell) return null;
          return {
            text: dayTip(cell.date, levels[day] ?? 0),
            outline: boxPath(cell.x - 0.5, cell.y - 0.5, cell.width - 0.5, pitch - 0.5, 3),
          };
        },
      };
    },
    key() {
      const size = 14;
      const cells = classes.map((_, level) => ({ x: level * 16 + 1, y: 1, width: size, date: SAMPLE_DATE }));
      const width = classes.length * 16;
      return [
        'Less',
        svg('svg', { class: 'oc-activity-key', width, height: 18 }, marks(cells, [0, 1, 2, 3, 4], size)),
        'More',
      ];
    },
    mark: () => markOf(buttonMark()),
    preview() {
      const size = 14.6;
      const cells = Array.from({ length: 40 }, (_, day) => ({
        x: (PREVIEW.width - 10 * size) / 2 + Math.floor(day / 4) * size,
        y: (PREVIEW.height - 4 * size) / 2 + (day % 4) * size,
        width: size,
        date: SAMPLE_DATE,
      }));
      return previewOf(marks(cells, sampleLevels(cells.length), size));
    },
  });
}

/** A stroke of a pen: full at the start, thin where the pen lifts, a little bent. */
function stroke(
  [x0, y0]: readonly [number, number],
  [x1, y1]: readonly [number, number],
  [start, end]: readonly [number, number],
  bend: number,
): string {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const nx = (y0 - y1) / length;
  const ny = (x1 - x0) / length;
  const a = start / 2;
  const b = end / 2;
  const middle = (start + end) / 4 + 0.08;
  const mx = (x0 + x1) / 2 + nx * bend;
  const my = (y0 + y1) / 2 + ny * bend;
  const at = (x: number, y: number, side: number): string => `${round(x + nx * side)} ${round(y + ny * side)}`;
  return `M${at(x0, y0, a)}Q${at(mx, my, middle)} ${at(x1, y1, b)}A${round(b)} ${round(b)} 0 0 0 ${at(x1, y1, -b)}Q${at(mx, my, -middle)} ${at(x0, y0, -a)}A${round(a)} ${round(a)} 0 0 0 ${at(x0, y0, a)}Z`;
}

/** Level 1 is one stroke, 2 a cross, 3 a larger and heavier cross, 4 a cross gone over twice. */
const crossMark: Mark = (x, y, size, level, day) => {
  if (!level) return '';
  const unit = size / 14;
  const loose = (purpose: number, amount: number): number => (steady(day, purpose) - 0.5) * 2 * amount * unit;
  const left = x + 2.6 * unit;
  const right = x + size - 3.4 * unit;
  const top = y + 2.6 * unit;
  const bottom = y + size - 3.4 * unit;
  const weight = ([0, 1.35, 1.35, 1.95, 2.1][level] ?? 0) * unit ** 0.75;
  const over = level > 2 ? 0.9 * unit : 0;
  let out = stroke(
    [right + over + loose(4, 0.8), top - over + loose(5, 0.8)],
    [left - over + loose(6, 0.8), bottom + over + loose(7, 0.8)],
    [weight, weight * 0.6],
    loose(3, 0.9),
  );
  if (level > 1)
    out += stroke(
      [left - over + loose(8, 0.8), top - over + loose(9, 0.8)],
      [right + over + loose(10, 0.9), bottom + over + loose(11, 0.9)],
      [weight, weight * 0.55],
      loose(12, 0.9),
    );
  if (level > 3) {
    const off = (steady(day, 19) < 0.5 ? -1.9 : 1.9) * unit;
    out += stroke(
      [right + 0.6 * unit + off * 0.6, top + off * 0.6],
      [left + off * 0.8, bottom + off * 0.7],
      [weight * 0.62, weight * 0.38],
      loose(15, 0.7),
    );
    out += stroke(
      [left + off * 0.6, top - off * 0.6],
      [right + off * 0.7, bottom - off * 0.7],
      [weight * 0.62, weight * 0.38],
      loose(18, 0.7),
    );
  }
  return out;
};

/** Squared paper: a fine line between two days, and a stronger one where a month ends. */
const paper = (cells: readonly Cell[], size: number): Children => {
  let fine = '';
  let strong = '';
  const month = (day: number): number => cells[day]?.date.getMonth() ?? -1;
  cells.forEach(({ x, y, width, date }, day) => {
    fine += `M${round(x - 0.5)} ${round(y - 0.5)}h${round(width)}v${round(size)}h${round(-width)}Z`;
    if (date.getDate() === 1 && day && date.getDay()) strong += `M${round(x - 0.5)} ${round(y - 0.5)}h${round(width)}`;
    if (day >= 7 && month(day - 7) !== date.getMonth() && cells[day - 7]?.y === y)
      strong += `M${round(x - 0.5)} ${round(y - 0.5)}v${round(size)}`;
  });
  return [path('oc-activity-paper', fine), path('oc-activity-paper-month', strong)];
};

/** Two legs of yarn. Their tip sits in the notch of the stitch below, with a thin gap on all sides. */
const knitMark = (x: number, y: number, size: number): string => {
  const unit = size / 14;
  const leg = (side: number): string => {
    const at = (px: number, py: number): string => `${round(x + size / 2 + side * px * unit)} ${round(y + py * unit)}`;
    return `M${at(0.45, 5.6)}C${at(1.5, 3.4)} ${at(3.4, 0.6)} ${at(5, -0.5)}C${at(6.2, -1.2)} ${at(6.7, -0.4)} ${at(6.6, 1.2)}C${at(6.5, 5)} ${at(5.7, 8.6)} ${at(4.6, 10.6)}C${at(3.2, 13.2)} ${at(1.7, 15.4)} ${at(0.45, 17.2)}Z`;
  };
  return leg(-1) + leg(1);
};

const MOON_RADIUS = 0.42;
/** The lit share of the face. A half and an almost full moon must differ at 10 px too. */
const MOON_FACE = [0, 0.2, 0.5, 0.84, 1];
const MOON_TILT = 0.42;

const moonMark: Mark = (x, y, size, level) => {
  if (!level) return '';
  const radius = size * MOON_RADIUS;
  const cx = x + size / 2 - 0.5;
  const cy = y + size / 2 - 0.5;
  if (level === 4) return circlePath(cx, cy, radius);
  const ux = Math.sin(MOON_TILT) * radius;
  const uy = -Math.cos(MOON_TILT) * radius;
  const bulge = 1 - 2 * (MOON_FACE[level] ?? 0);
  const inner = Math.max(0.01, Math.abs(bulge) * radius);
  return `M${round(cx + ux)} ${round(cy + uy)}A${round(radius)} ${round(radius)} 0 0 1 ${round(cx - ux)} ${round(cy - uy)}A${round(inner)} ${round(radius)} ${round((MOON_TILT * 180) / Math.PI)} 0 ${bulge > 0 ? 0 : 1} ${round(cx + ux)} ${round(cy + uy)}Z`;
};

const moonGround = (cells: readonly Cell[], size: number): Children =>
  path(
    'oc-activity-fill-0',
    cells.map(({ x, y }) => circlePath(x + size / 2 - 0.5, y + size / 2 - 0.5, size * MOON_RADIUS)).join(''),
  );

const BIT_ORDER = [
  [0, 1],
  [1, 0],
  [0, 0],
  [1, 1],
] as const;

/** The first `count` of the four bits of a day. The gap in a day is half the gap between two days. */
function bits(x: number, y: number, size: number, count: number): string {
  const outer = Math.max(2.4, size * 0.2);
  const inner = Math.max(0.8, outer * 0.4);
  const bit = (size - outer - inner) / 2;
  return BIT_ORDER.slice(0, count)
    .map(([column, row]) => boxPath(x + column * (bit + inner), y + row * (bit + inner), bit, bit, size * 0.06))
    .join('');
}

const LINE_CLASSES = [1, 2, 3, 4].map((level) => `oc-activity-line-${String(level)}`);

export const crosses = cellLook({
  mark: crossMark,
  classes: [
    'oc-activity-fill-0',
    'oc-activity-line-3',
    'oc-activity-line-4',
    'oc-activity-line-4',
    'oc-activity-line-4',
  ],
  ground: paper,
  buttonMark: () => path('oc-activity-line-4', crossMark(0, 0, 15, 3, 12)),
});

export const knitted = cellLook({
  mark: (x, y, size) => knitMark(x, y, size),
  classes: ['oc-activity-fill-0', ...LINE_CLASSES],
  buttonMark: () => [
    path('oc-activity-line-4', knitMark(-0.4, 0.8, 7.4) + knitMark(7, 0.8, 7.4)),
    path('oc-activity-line-2', knitMark(-0.4, 8, 4.8) + knitMark(7, 8, 4.8)),
  ],
});

export const moons = cellLook({
  mark: moonMark,
  classes: [
    'oc-activity-fill-0',
    'oc-activity-line-3',
    'oc-activity-line-3',
    'oc-activity-line-4',
    'oc-activity-line-4',
  ],
  ground: moonGround,
  buttonMark: () => [
    path('oc-activity-fill-0', circlePath(7, 7, 6.3)),
    path('oc-activity-line-4', moonMark(0, 0, 15, 2, 0)),
  ],
});

export const fourBits = cellLook({
  mark: (x, y, size, level) => bits(x, y, size, level),
  classes: ['oc-activity-fill-0', ...LINE_CLASSES.map(() => 'oc-activity-line-4')],
  ground: (cells, size) => path('oc-activity-fill-0', cells.map(({ x, y }) => bits(x, y, size, 4)).join('')),
  buttonMark: () => [path('oc-activity-fill-0', bits(0, 0, 16, 4)), path('oc-activity-line-4', bits(0, 0, 16, 3))],
});
