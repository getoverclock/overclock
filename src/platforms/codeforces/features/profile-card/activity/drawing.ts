import { type Children, svg } from '@/core/dom/create-element';

/** The size of a preview in the picker, in the units of its `viewBox`. */
export const PREVIEW = { width: 150, height: 64 };
const MARK_SIZE = 14;

/** Two decimals: a path with hundreds of marks stays short. */
export const round = (value: number): string => String(Math.round(value * 100) / 100);

/** A steady number from 0 to 1 for a day and a purpose, so a look is the same at every visit. */
export function steady(index: number, purpose: number): number {
  let value = Math.imul(index + 5000, 374_761_393) + Math.imul(purpose + 17, 668_265_263);
  value = Math.imul(value ^ (value >>> 13), 1_274_126_177);
  value = Math.imul(value ^ (value >>> 15), 2_246_822_519);
  return ((value ^ (value >>> 16)) >>> 0) / 4_294_967_296;
}

/** Path data of a rounded box. */
export function boxPath(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height / 2);
  const arc = (dx: number, dy: number): string => `a${round(r)} ${round(r)} 0 0 1 ${round(dx)} ${round(dy)}`;
  return `M${round(x + r)} ${round(y)}h${round(width - 2 * r)}${arc(r, r)}v${round(height - 2 * r)}${arc(-r, r)}h${round(2 * r - width)}${arc(-r, -r)}v${round(2 * r - height)}${arc(r, -r)}Z`;
}

/** Path data of a circle. */
export const circlePath = (x: number, y: number, r: number): string =>
  `M${round(x - r)} ${round(y)}a${round(r)} ${round(r)} 0 1 0 ${round(2 * r)} 0a${round(r)} ${round(r)} 0 1 0 ${round(-2 * r)} 0Z`;

/** A path with a class of kit/activity.css, or nothing for empty path data. */
export const path = (className: string, d: string): SVGPathElement | null =>
  d ? svg('path', { class: className, d }) : null;

/** The small drawing of a look on the button beside the year list. */
export const markOf = (children: Children): SVGSVGElement =>
  svg(
    'svg',
    { viewBox: `0 0 ${MARK_SIZE} ${MARK_SIZE}`, width: MARK_SIZE, height: MARK_SIZE, 'aria-hidden': 'true' },
    children,
  );

export const previewOf = (children: Children): SVGSVGElement =>
  svg('svg', { viewBox: `0 0 ${PREVIEW.width} ${PREVIEW.height}`, 'aria-hidden': 'true' }, children);

/** The levels a preview shows: an even mix, so each look shows all of its marks also for a person with few days. */
export function sampleLevels(days: number): number[] {
  return Array.from({ length: days }, (_, day) => {
    if (steady(day, 41) < 0.36) return 0;
    const value = steady(day, 1);
    return value < 0.34 ? 1 : value < 0.62 ? 2 : value < 0.84 ? 3 : 4;
  });
}
