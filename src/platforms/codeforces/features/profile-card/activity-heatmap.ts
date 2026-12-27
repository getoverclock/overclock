import { el } from '@/core/dom/create-element';
import { dayKey } from '@/platforms/codeforces/activity-days';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];
/** The rating graph's plot padding (`PAD.left`, `PAD.right` in svg-graph.ts), so both plots share their edges. */
export const HEAT_GUTTER = { left: 44, right: 8 };

/** Columns of seven days, Sunday first, from the week of `from` to the week of `to`; days outside the range are null. */
export function heatmapWeeks(from: Date, to: Date): (Date | null)[][] {
  const first = new Date(from.getFullYear(), from.getMonth(), from.getDate() - from.getDay());
  const last = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const weeks: (Date | null)[][] = [];
  for (let offset = 0; ; offset += 7) {
    const sunday = new Date(first.getFullYear(), first.getMonth(), first.getDate() + offset);
    if (sunday > last) break;
    weeks.push(
      Array.from({ length: 7 }, (_, weekday) => {
        const day = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + weekday);
        return day < start || day > last ? null : day;
      }),
    );
  }
  return weeks;
}

/**
 * Whole pixel cell and gap for `columns` weeks in `gridWidth` px: a 3 px gap, or 2 px when the cell would be under
 * 12 px, and the largest cell for which the columns and gaps fit.
 */
export function heatmapCellSize(gridWidth: number, columns: number): { cell: number; gap: number } {
  const fit = (gap: number): number => Math.floor((gridWidth - (columns - 1) * gap) / columns);
  const gap = fit(3) < 12 ? 2 : 3;
  return { cell: Math.max(1, fit(gap)), gap };
}

/** The smallest day that can be read and touched. Where the weeks do not fit with it, they scroll. */
const LEAST_CELL = 8;
const LEAST_GAP = 2;

/**
 * Gives the days their size for the width of `root`. Weeks that do not fit scroll beside the weekday names, and open at
 * the newest one.
 */
export function fitHeatmap(root: HTMLElement): void {
  const columns = Number(root.style.getPropertyValue('--oc-heat-columns'));
  const scroller = root.querySelector<HTMLElement>('.oc-heat-scroll');
  const width = root.clientWidth - HEAT_GUTTER.left - HEAT_GUTTER.right;
  if (width <= 0 || !columns || !scroller) return;
  const natural = heatmapCellSize(width, columns);
  const scrolls = natural.cell < LEAST_CELL;
  const { cell, gap } = scrolls ? { cell: LEAST_CELL, gap: LEAST_GAP } : natural;
  root.style.setProperty('--oc-heat-cell', `${String(cell)}px`);
  root.style.setProperty('--oc-heat-gap', `${String(gap)}px`);
  if (scrolls === scroller.hasAttribute('tabindex')) return;
  root.toggleAttribute('data-oc-heat-scrolls', scrolls);
  // Nothing inside an image can be reached with the keyboard.
  root.setAttribute('role', scrolls ? 'group' : 'img');
  if (!scrolls) {
    for (const name of ['tabindex', 'role', 'aria-label']) scroller.removeAttribute(name);
    return;
  }
  scroller.tabIndex = 0;
  scroller.setAttribute('role', 'region');
  scroller.setAttribute('aria-label', 'Weeks');
  const newestEnd = (Number(root.dataset.ocNewestWeek) + 1) * (LEAST_CELL + LEAST_GAP) - LEAST_GAP;
  scroller.scrollLeft = newestEnd - scroller.clientWidth;
}

/** Days in a row with activity that end today or yesterday. */
export function currentStreak(days: ReadonlyMap<string, number>, today: Date): number {
  const at = (back: number): Date => new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
  let back = days.has(dayKey(at(0))) ? 0 : 1;
  let streak = 0;
  while (days.has(dayKey(at(back)))) {
    streak += 1;
    back += 1;
  }
  return streak;
}

const TIP_DATE = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

/** What the tooltip of a day says. */
export const dayTip = (day: Date, level: number): string =>
  level ? TIP_DATE.format(day) : `${TIP_DATE.format(day)}, no activity`;

/** The name of a month above the week it starts in, where there is room for it: `[column, name]`. */
export function monthLabels(weeks: readonly (readonly (Date | null)[])[]): [number, string][] {
  const labels: [number, string][] = [];
  let lastLabel = -Infinity;
  weeks.forEach((week, column) => {
    const first = week.find((day) => day?.getDate() === 1);
    if (!first || column - lastLabel < 3) return;
    lastLabel = column;
    labels.push([column, MONTHS[first.getMonth()] ?? '']);
  });
  return labels;
}

/** Fills `root` with the month labels, the weekday labels and one cell per day. */
export function drawHeatmap(
  root: HTMLElement,
  { days, from, to, today }: { days: ReadonlyMap<string, number>; from: Date; to: Date; today: Date },
): void {
  const weeks = heatmapWeeks(from, to);
  root.dataset.ocNewestWeek = String(weeks.findLastIndex((week) => week.some((day) => day && day <= today)));
  root.style.setProperty('--oc-heat-columns', String(weeks.length));
  const months = monthLabels(weeks).map(([column, name]) => {
    const label = el('span', { class: 'oc-heat-month' }, name);
    label.style.gridColumnStart = String(column + 1);
    label.toggleAttribute('data-oc-heat-month-last', column > weeks.length - 3);
    return label;
  });
  const cells = weeks.flatMap((week) =>
    week.map((day) => {
      if (!day) return el('i', { class: 'oc-heat-pad' });
      const level = days.get(dayKey(day)) ?? 0;
      return el('i', { 'data-level': String(level), 'data-tip': dayTip(day, level) });
    }),
  );
  root.replaceChildren(
    el('div', { class: 'oc-heat-body' }, [
      el(
        'div',
        { class: 'oc-heat-days', 'aria-hidden': 'true' },
        WEEKDAY_LABELS.map((name) => el('span', null, name)),
      ),
      el('div', { class: 'oc-heat-scroll' }, [
        el('div', { class: 'oc-heat-months', 'aria-hidden': 'true' }, months),
        el('div', { class: 'oc-heat-grid' }, cells),
      ]),
    ]),
  );
}
