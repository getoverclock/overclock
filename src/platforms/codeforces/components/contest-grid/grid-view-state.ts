import { type GridKind, KINDS, ROW_FILTERS, type RowFilter } from './model';

/**
 * The key in the site's own storage. `sessionStorage` holds what Back from a problem must bring back in this tab;
 * `localStorage` holds what the user chose for every tab and visit.
 */
const VIEW_KEY = 'oc-contest-grid';

export interface GridView {
  readonly kinds: readonly GridKind[];
  readonly rows: RowFilter;
  /** The upcoming contests are unfolded. */
  readonly upcoming: boolean;
  /** The user closed the legend; it then opens from the Key button. */
  readonly keyClosed: boolean;
}

const LASTING = ['rows', 'keyClosed'] as const satisfies readonly (keyof GridView)[];

function readStored(from: () => Storage): Readonly<Record<string, unknown>> {
  try {
    const stored: unknown = JSON.parse(from().getItem(VIEW_KEY) ?? 'null');
    return typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  } catch {
    // The site may block storage, or a page script wrote something else: the grid starts with every row.
    return {};
  }
}

export function readGridView(): GridView {
  const { kinds, upcoming } = readStored(() => sessionStorage);
  const { rows, keyClosed } = readStored(() => localStorage);
  return {
    kinds: KINDS.flatMap(([kind]) => (Array.isArray(kinds) && kinds.includes(kind) ? kind : [])),
    rows: ROW_FILTERS.find(([filter]) => filter === rows)?.[0] ?? 'all',
    upcoming: upcoming === true,
    keyClosed: keyClosed === true,
  };
}

export function storeGridView(change: Partial<GridView>): void {
  const view = { ...readGridView(), ...change };
  const { rows, keyClosed, kinds, upcoming } = view;
  const isLasting = LASTING.some((name) => name in change);
  try {
    if (isLasting) localStorage.setItem(VIEW_KEY, JSON.stringify({ rows, keyClosed }));
    if (!isLasting || Object.keys(change).length > 1)
      sessionStorage.setItem(VIEW_KEY, JSON.stringify({ kinds, upcoming }));
  } catch {
    // As above: the choice then lasts until the page is left.
  }
}
