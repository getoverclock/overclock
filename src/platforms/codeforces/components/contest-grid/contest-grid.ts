import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import { contestEmblem, emblemLabel } from '@/platforms/codeforces/components/contest-card/emblem';
import type { SolvedCount } from '@/platforms/codeforces/my-contests';

import { drawSummary, patchTracks, type RatingSettings } from './grid-cells';
import type { GridData } from './grid-data';
import { drawHeadLines, drawLegend, pageFiltersButton } from './grid-head';
import { attachGridKeys, keepTabStop } from './grid-keys';
import { attachGridTip } from './grid-tip';
import { readGridView, storeGridView } from './grid-view-state';
import {
  type GridContest,
  type GridKind,
  type GridRow,
  gridRow,
  kindOf,
  KINDS,
  type PageShare,
  passesRowFilter,
  ROW_FILTERS,
  type RowFilter,
  shortTitle,
  type Siblings,
  thinPageShare,
  TRACKS,
} from './model';
import { contestsOnAllPages, monthRange, TRIED_ON_ALL_PAGES } from './page-facts';

/** A past contest as its row on the page tells it. */
export interface GridSource extends GridContest {
  /** "Dec 15", or "Dec 15, 2024" for a date far away. */
  readonly day: string;
  /** The start as `2026-12-22T17:35:00`. */
  readonly iso: string;
  readonly href: string;
  readonly standingsHref: string | null;
  readonly virtualHref: string | null;
}

/** Rows drawn whole at once; the ones further down get their cells when they come near, as in Lineup. */
const ROWS_AT_ONCE = 24;
const NEAR = '1200px 0px';

const count = (value: number): string => value.toLocaleString('en-US');

interface DrawnRow {
  readonly source: GridSource;
  readonly node: HTMLElement;
  /** `null` until the row comes near. */
  parts: { readonly strip: HTMLElement; readonly sum: HTMLElement } | null;
  row: GridRow | null;
}

export interface ContestGrid {
  readonly root: HTMLElement;
  readonly showData: (data: GridData) => void;
  readonly showSettings: (settings: RatingSettings) => void;
  /** Codeforces' own solved count of a contest, which it writes into the row some time after the page loaded. */
  readonly showPageCount: (contestId: number, solved: SolvedCount) => void;
  /** The page numbers are parsed: the head can say how many contests there are. */
  readonly showPage: () => void;
  readonly remove: () => void;
}

/**
 * Draws the past contests as a grid: a row per contest, a cell per problem. The first draw needs only the page; data
 * fills cells of fixed size, so nothing moves when it arrives.
 */
export function drawContestGrid(
  sources: readonly GridSource[],
  isSignedIn: boolean,
  {
    onScreen,
    onRetry,
  }: {
    readonly onScreen: (contestIds: readonly number[], isOnScreen: boolean) => void;
    readonly onRetry: () => void;
  },
): ContestGrid {
  // Until the settings are read no rating shows.
  let settings: RatingSettings = { ratingDisplay: 'hidden', revealAfterSolve: false };
  let data: GridData | null = null;
  let thin: PageShare | null = null;
  const pageCounts = new Map<number, SolvedCount>();
  const view = readGridView();
  const kinds = new Set<GridKind>(view.kinds);
  let rowFilter: RowFilter = isSignedIn ? view.rows : 'all';

  const root = el('section', { class: 'oc oc-contest-grid', 'aria-label': 'Past contests by problem' });
  const rows = sources.map((source): DrawnRow => ({ source, node: rowShell(source), parts: null, row: null }));
  const rowOfNode = new Map<Element, DrawnRow>(rows.map((row) => [row.node, row]));

  const drawParts = (drawn: DrawnRow): void => {
    if (drawn.parts) return;
    const { node, source } = drawn;
    const strip = el('div', { class: 'oc-contest-grid__tracks', role: 'none', 'data-list': 'blank' });
    const sum = el('span', { class: 'oc-contest-grid__sum', role: 'gridcell' });
    drawn.parts = { strip, sum };
    node.prepend(contestEmblem(source.name));
    node.append(strip, sum, ...rowActions(source));
    patchRow(drawn);
  };
  const patchRow = ({ parts, row, source }: DrawnRow): void => {
    if (!parts || !row) return;
    patchTracks(parts.strip, row, settings);
    drawSummary(parts.sum, row, { isSignedIn, pageCount: pageCounts.get(source.id) ?? null });
  };

  const near = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        const drawn = rowOfNode.get(target);
        if (!isIntersecting || !drawn) continue;
        near.unobserve(target);
        drawParts(drawn);
      }
    },
    { rootMargin: NEAR },
  );
  const visible = new IntersectionObserver((entries) => {
    const ids = (isIntersecting: boolean): number[] =>
      entries.flatMap((entry) =>
        entry.isIntersecting === isIntersecting ? (rowOfNode.get(entry.target)?.source.id ?? []) : [],
      );
    onScreen(ids(false), false);
    onScreen(ids(true), true);
  });

  const totals = el('div', { class: 'oc-contest-grid__totals', role: 'status' });
  const legend = el('div', { class: 'oc-contest-grid__legend' });
  const range = monthRange(sources[0]?.iso ?? '', sources.at(-1)?.iso ?? '');
  let onAllPages: number | null = null;
  const empty = el('div', { class: 'oc-contest-grid__empty', hidden: true }, 'No contest matches these filters.');

  const showLegend = (isOpen: boolean): void => {
    storeGridView({ keyClosed: !isOpen });
    root.toggleAttribute('data-key-closed', !isOpen);
    root.toggleAttribute('data-key-open', isOpen);
  };
  root.toggleAttribute('data-key-closed', isSignedIn && view.keyClosed);
  const closeLegend = (): void => {
    showLegend(false);
  };
  const key = isSignedIn
    ? el(
        'button',
        {
          type: 'button',
          class: 'oc-contest-grid__key',
          'aria-label': 'Key to the cells',
          'data-oc-works-alone': 'grid-key',
          onclick: byUser(() => {
            showLegend(true);
          }),
        },
        'Key',
      )
    : null;
  let hasUnrated = false;
  const showLegendWords = (): void => {
    drawLegend(legend, settings, { isSignedIn, hasUnrated, onClose: closeLegend });
  };

  const showTookPart = (): void => {
    const button = rowBar.querySelector<HTMLElement>('[data-filter="took"]');
    // The button that was pressed goes away with its line, so the focus moves to the choice it made.
    pressOnly(rowBar, button);
    button?.focus();
    pickRows('took');
  };
  const drawTotals = (): void => {
    const shown = rows.filter(({ node }) => !node.hidden);
    drawHeadLines(
      totals,
      {
        rows: shown.flatMap(({ row }) => row ?? []),
        shown: shown.length,
        onPage: rows.length,
        isSignedIn,
        submissions: data?.submissions ?? (isSignedIn ? 'loading' : 'known'),
        oldSince: data?.oldSince ?? null,
        problemsFailed: data?.problemsFailed ?? false,
        siblings: data?.siblings ?? noSiblings,
        range,
        onAllPages,
        thin: rowFilter === 'all' && kinds.size === 0 ? thin : null,
      },
      { onRetry, onTookPart: showTookPart, key },
    );
    empty.hidden = shown.length > 0;
  };

  const applyFilters = (): void => {
    for (const { node, source, row } of rows)
      node.hidden =
        (kinds.size > 0 && !kinds.has(kindOf(source.name))) || (row !== null && !passesRowFilter(row, rowFilter));
    drawTotals();
    keepTabStop(root);
  };
  const onFilter = (): void => {
    storeGridView({ kinds: [...kinds] });
    applyFilters();
  };

  const kindBar = kindButtons(sources, kinds, onFilter);
  const showRowFilter = (): void => {
    root.dataset.rows = rowFilter;
  };
  const pickRows = (filter: RowFilter): void => {
    rowFilter = filter;
    storeGridView({ rows: rowFilter });
    showRowFilter();
    applyFilters();
  };
  const rowBar = rowButtons(rowFilter, pickRows);
  showRowFilter();

  const table = el('div', { class: 'oc-contest-grid__table', role: 'grid', 'aria-label': 'Past contests by problem' }, [
    columnHead(isSignedIn ? 'Solved' : 'Problems'),
    ...rows.map(({ node }) => node),
  ]);
  root.append(
    el('div', { class: 'oc-contest-grid__bar' }, [kindBar, pageFiltersButton()]),
    el('div', { class: 'oc-contest-grid__card' }, [
      el('div', { class: 'oc-contest-grid__head' }, [
        totals,
        // Every row would pass or fail alike while nobody is signed in.
        isSignedIn &&
          el('div', { class: 'oc-contest-grid__side' }, [
            el('div', { class: 'oc-contest-grid__own' }, [
              el('span', { class: 'oc-contest-grid__scope', 'aria-hidden': 'true' }, 'This page'),
              rowBar,
            ]),
            el('div', { class: 'oc-contest-grid__quiet oc-contest-grid__beside' }, [
              el('span', null, [
                'Took part ',
                el('a', { href: TRIED_ON_ALL_PAGES, 'aria-label': 'Took part on all pages' }, 'on all pages'),
              ]),
            ]),
          ]),
        legend,
      ]),
      table,
      empty,
    ]),
  );
  root.toggleAttribute(
    'data-years',
    sources.some(({ day }) => day.includes(',')),
  );
  root.toggleAttribute('data-signed-out', !isSignedIn);
  attachGridTip(root, () => settings);
  attachGridKeys(root, (node) => {
    const drawn = rowOfNode.get(node);
    if (drawn) drawParts(drawn);
  });
  for (const [i, drawn] of rows.entries()) {
    if (i < ROWS_AT_ONCE) drawParts(drawn);
    else near.observe(drawn.node);
    visible.observe(drawn.node);
  }
  showLegendWords();
  // A stored filter hides rows once the stored submissions are read, a moment after the first paint. Until then the
  // rows keep their place unseen, so none of them jumps.
  root.toggleAttribute('data-pending', rowFilter !== 'all');
  applyFilters();

  return {
    root,
    showData: (next) => {
      data = next;
      root.removeAttribute('data-pending');
      root.toggleAttribute('data-unknown', next.submissions !== 'known');
      for (const drawn of rows) {
        drawn.row = gridRow(drawn.source, next.siblings.get(drawn.source.id) ?? [], next.sources);
        patchRow(drawn);
      }
      thin = isSignedIn
        ? thinPageShare(
            rows.flatMap(({ row }) => row ?? []),
            next.sources.roles,
          )
        : null;
      const isBlank = rows.some(({ row }) => row?.cells.some(({ problem }) => !problem.rating));
      if (isBlank !== hasUnrated) {
        hasUnrated = isBlank;
        showLegendWords();
      }
      applyFilters();
    },
    showSettings: (next) => {
      settings = { ratingDisplay: next.ratingDisplay, revealAfterSolve: next.revealAfterSolve };
      showLegendWords();
      for (const drawn of rows) patchRow(drawn);
    },
    showPageCount: (contestId, solved) => {
      pageCounts.set(contestId, solved);
      const drawn = rows.find(({ source }) => source.id === contestId);
      if (drawn) patchRow(drawn);
    },
    showPage: () => {
      onAllPages = contestsOnAllPages(rows.length);
      drawTotals();
    },
    remove: () => {
      near.disconnect();
      visible.disconnect();
      root.remove();
    },
  };
}

const noSiblings: Siblings = new Map();

function rowShell({ id, name, href, day }: GridSource): HTMLElement {
  return el('div', { class: 'oc-contest-grid__row', role: 'row', 'data-contest': id }, [
    el(
      'a',
      {
        class: 'oc-contest-grid__name',
        role: 'rowheader',
        tabindex: -1,
        href,
        title: name.raw,
        'aria-label': name.raw,
      },
      shortTitle(name),
    ),
    el('span', { class: 'oc-contest-grid__date', role: 'gridcell' }, day),
  ]);
}

function rowActions({ name, standingsHref, virtualHref }: GridSource): HTMLElement[] {
  if (!standingsHref && !virtualHref) return [];
  const action = (href: string | null, words: string): HTMLElement | null =>
    href === null
      ? null
      : el('a', { href, role: 'gridcell', tabindex: -1, 'aria-label': `${words}, ${name.raw}` }, words);
  return [
    el('div', { class: 'oc-contest-grid__acts', role: 'none' }, [
      action(standingsHref, 'Standings'),
      action(virtualHref, 'Virtual'),
    ]),
    // On a phone nothing hovers: this shows the links, which show while the focus is in the row.
    el('button', {
      type: 'button',
      class: 'oc-contest-grid__open',
      tabindex: -1,
      'aria-label': `Standings and Virtual, ${name.raw}`,
      'data-oc-works-alone': 'grid-row-links',
      onclick: byUser((event: MouseEvent) => {
        const row = (event.currentTarget as HTMLElement).closest('.oc-contest-grid__row');
        row?.querySelector<HTMLElement>('.oc-contest-grid__acts > a')?.focus();
      }),
    }),
  ];
}

function columnHead(countWords: string): HTMLElement {
  const label = (words: string, name: string): HTMLElement =>
    el('span', { class: `oc-contest-grid__${name}-head`, role: 'columnheader' }, words);
  return el('div', { class: 'oc-contest-grid__columns', role: 'row' }, [
    label('Contest', 'name'),
    label('Date', 'date'),
    keepUntranslated(
      el(
        'div',
        { class: 'oc-contest-grid__letters', role: 'none' },
        Array.from(TRACKS, (letter, i) => el('span', { role: 'columnheader', 'data-track': i + 1 }, letter)),
      ),
    ),
    label(countWords, 'sum'),
  ]);
}

function kindButtons(sources: readonly GridSource[], picked: Set<GridKind>, onChange: () => void): HTMLElement {
  const bar = el('div', { class: 'oc-contest-grid__kinds', role: 'group', 'aria-label': 'Kind and division' });
  const paint = (): void => {
    for (const button of bar.children) {
      const kind = KINDS.find(([id]) => id === (button as HTMLElement).dataset.kind)?.[0];
      button.setAttribute('aria-pressed', String(kind ? picked.has(kind) : picked.size === 0));
    }
  };
  const button = (kind: GridKind | null, words: string, contests: number): HTMLElement =>
    el(
      'button',
      {
        type: 'button',
        class: 'oc-contest-grid__kind',
        'data-kind': kind,
        'data-oc-works-alone': 'grid-kinds',
        onclick: byUser(() => {
          if (!kind) picked.clear();
          else if (!picked.delete(kind)) picked.add(kind);
          paint();
          onChange();
        }),
      },
      [
        kind && contestEmblem({ emblem: kind === 'other' ? 'generic' : kind, flags: PLAIN_FLAGS }),
        words,
        el('i', null, count(contests)),
      ],
    );
  const contestsOf = (kind: GridKind): number => sources.filter(({ name }) => kindOf(name) === kind).length;
  // A stored choice of a kind this page has no row of would hide every row without a pressed button.
  for (const kind of [...picked]) if (contestsOf(kind) === 0) picked.delete(kind);
  bar.append(
    button(null, 'All', sources.length),
    ...KINDS.flatMap(([kind, words]) => {
      const contests = contestsOf(kind);
      return contests ? button(kind, words, contests) : [];
    }),
  );
  paint();
  return bar;
}

const PLAIN_FLAGS = {
  unrated: false,
  rated: false,
  prizes: false,
  mirror: false,
  unofficial: false,
  teams: false,
  onsiteOnly: false,
  practice: false,
  open: false,
} as const;

function pressOnly(bar: HTMLElement, pressed: EventTarget | null): void {
  for (const button of bar.children) button.setAttribute('aria-pressed', String(button === pressed));
}

function rowButtons(current: RowFilter, onPick: (filter: RowFilter) => void): HTMLElement {
  const bar = el('div', {
    class: 'oc-segmented oc-segmented--sm oc-contest-grid__rows',
    role: 'group',
    'aria-label': 'Rows on this page',
  });
  bar.append(
    ...ROW_FILTERS.map(([filter, words]) =>
      el(
        'button',
        {
          type: 'button',
          'data-filter': filter,
          'aria-pressed': String(filter === current),
          'data-oc-works-alone': 'grid-row-filter',
          onclick: byUser((event: MouseEvent) => {
            pressOnly(bar, event.currentTarget);
            onPick(filter);
          }),
        },
        words,
      ),
    ),
  );
  return bar;
}

/** "Div. 1", the name a twin's contest goes by in a tooltip. */
export const siblingLabel = (name: GridSource['name']): string =>
  emblemLabel({ emblem: name.emblem, flags: { ...name.flags, unrated: false } });
