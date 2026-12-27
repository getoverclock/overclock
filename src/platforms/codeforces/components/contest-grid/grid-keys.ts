const STOP = '.oc-contest-grid__name, a.oc-contest-grid__cell, .oc-contest-grid__acts > a';
const ROW = '.oc-contest-grid__row';

/** The stops of a row that show: a split problem is one cell on a phone and a cell per part elsewhere. */
const stopsOf = (row: Element): HTMLElement[] =>
  [...row.querySelectorAll<HTMLElement>(STOP)].filter((stop) => getComputedStyle(stop).display !== 'none');

function rowBeside(row: Element, step: 'previousElementSibling' | 'nextElementSibling'): HTMLElement | null {
  let next = row[step];
  while (next && (!next.matches(ROW) || (next as HTMLElement).hidden)) next = next[step];
  return next as HTMLElement | null;
}

function nearestInX(row: Element, to: Element): HTMLElement | undefined {
  const middle = (node: Element): number => {
    const { left, width } = node.getBoundingClientRect();
    return left + width / 2;
  };
  const x = middle(to);
  return stopsOf(row).sort((a, b) => Math.abs(middle(a) - x) - Math.abs(middle(b) - x))[0];
}

/**
 * Makes the grid one tab stop with arrow keys inside: left and right through a row, up and down to the nearest stop of
 * the next row shown, Home and End to the ends of the row. `drawRow` draws a row that waits to come near.
 */
export function attachGridKeys(root: HTMLElement, drawRow: (row: HTMLElement) => void): void {
  let current: HTMLElement | null = null;
  const makeCurrent = (stop: HTMLElement): void => {
    if (current && current !== stop) current.tabIndex = -1;
    current = stop;
    stop.tabIndex = 0;
  };
  root.addEventListener('focusin', (event) => {
    const stop = event.target instanceof Element ? event.target.closest<HTMLElement>(STOP) : null;
    if (stop) makeCurrent(stop);
  });
  root.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const at = event.target instanceof Element ? event.target.closest<HTMLElement>(STOP) : null;
    const row = at?.closest<HTMLElement>(ROW);
    if (!at || !row) return;
    const stops = stopsOf(row);
    let to: HTMLElement | undefined;
    switch (event.key) {
      case 'ArrowLeft':
        to = stops[stops.indexOf(at) - 1];
        break;
      case 'ArrowRight':
        to = stops[stops.indexOf(at) + 1];
        break;
      case 'Home':
        to = stops[0];
        break;
      case 'End':
        to = stops.at(-1);
        break;
      case 'ArrowUp':
      case 'ArrowDown': {
        const next = rowBeside(row, event.key === 'ArrowUp' ? 'previousElementSibling' : 'nextElementSibling');
        if (next) {
          drawRow(next);
          to = nearestInX(next, at);
        }
        break;
      }
      default:
        return;
    }
    // The page must not scroll under a key the grid takes, also at its edge.
    event.preventDefault();
    to?.focus();
  });
}

/** Gives the grid its one tab stop again after a filter hid the row that had it. */
export function keepTabStop(root: HTMLElement): void {
  const held = root.querySelector<HTMLElement>(`${ROW}:not([hidden]) :is(${STOP})[tabindex="0"]`);
  if (held) return;
  for (const stop of root.querySelectorAll<HTMLElement>(`:is(${STOP})[tabindex="0"]`)) stop.tabIndex = -1;
  const first = root.querySelector<HTMLElement>(`${ROW}:not([hidden]) .oc-contest-grid__name`);
  if (first) first.tabIndex = 0;
}
