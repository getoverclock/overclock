import { browser } from 'wxt/browser';

import { el } from '@/core/dom/create-element';
import { isExtensionGone } from '@/core/features/extension-context';
import { timeAgo } from '@/core/format/time';
import type { CacheResult } from '@/core/storage/cache';
import { updateStoredValue } from '@/core/storage/stored-value';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import {
  FRIEND_CARDS_FRESH_MS,
  type FriendCards,
  knownCardsOf,
  loadFriendCards,
} from '@/platforms/codeforces/people/friend-cards';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { saveSettings } from '@/settings/settings';

import { rememberVisit } from './last-visit';
import {
  arrangeFriends,
  cornersOf,
  type Friend,
  type FriendGroup,
  type Grouping,
  matchesQuery,
  searchTextOf,
} from './model';
import {
  type BoxRow,
  dressFriendRow,
  fillFriendRow,
  type FriendRow,
  groupBox,
  labelsRow,
  plainBox,
  releaseFriendRow,
  takeFriendRows,
} from './rows';
import { type Choices, friendsToolbar, type Toolbar } from './toolbar';

/** Closed groups by grouping. */
export type ClosedGroups = Partial<Record<Grouping, readonly string[]>>;

/** The columns of Grid by the width of the table, widest first; one column below the last. A cell has 238 px or more. */
const GRID_COLUMNS = [
  [1192, 5],
  [952, 4],
  [732, 3],
  [512, 2],
] as const;
/** The edges of the page beside a table that has no aside. */
const PAGE_EDGES_PX = 48;

/** No line of the list is lower than this, so the rows it counts always fill the window. */
const LOWEST_LINE_PX = 40;
const ROWS_PER_TASK = 50;

/** One box on the page with its friends in their order. */
interface DrawnBox {
  readonly box: BoxRow;
  readonly group: FriendGroup | null;
  readonly handles: readonly string[];
}

export async function readClosedGroups(): Promise<ClosedGroups> {
  const key = STORAGE_KEYS.closedFriendGroups;
  return (await browser.storage.local.get<Record<string, ClosedGroups | undefined>>(key))[key] ?? {};
}

const setAttribute = (element: Element, name: string, value: string | null): void => {
  if (element.getAttribute(name) === value) return;
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
};

/** The people view on Codeforces' friends table. Its rows stay in their table body, which only changes their order. */
export class FriendsList {
  private readonly root = document.documentElement;
  private readonly stop = new AbortController();
  private readonly rows: ReadonlyMap<string, FriendRow>;
  /** Rows without a handle, which Codeforces does not send today: they stay, after the friends. */
  private readonly otherRows: readonly Element[];
  private readonly toolbar: Toolbar;
  private readonly foot = el('p', { class: 'oc oc-friends-foot' }, [
    'Ranked against each other on ',
    el('a', { class: 'oc-friends-foot__link', href: '/ratings/friends/true' }, 'Friends rating'),
  ]);
  private readonly noMatch = el('p', { class: 'oc oc-friends-none', role: 'status', hidden: true });
  /** Until the browser has laid out the table, its width is taken from the window: asking for it costs a layout. */
  private gridColumns = GRID_COLUMNS.find(
    ([width]) => window.matchMedia(`(width >= ${String(width + PAGE_EDGES_PX)}px)`).matches,
  )?.[1];
  /** An aside beside the table takes room, so the window does not tell how many columns fit. */
  private readonly room = new ResizeObserver((entries) => {
    const width = entries.at(-1)?.contentRect.width ?? 0;
    if (width === 0) return;
    const columns = GRID_COLUMNS.find(([least]) => width >= least)?.[1];
    if (columns === this.gridColumns) return;
    this.gridColumns = columns;
    this.layOut();
  });
  private readonly stars = new MutationObserver((records) => {
    this.followStars(records);
  });
  private cards: FriendCards = {};
  /** When Codeforces gave the cards, in milliseconds; 0 without an answer. */
  private cardsAt = 0;
  private boxes: readonly DrawnBox[] = [];
  private query = '';
  private trouble: string | null = null;
  private isOrderOld = false;
  private isLoading = false;
  /** Rows after the ones the window shows, which later tasks dress. */
  private laterRows: Element[] = [];

  constructor(
    private readonly frame: HTMLElement,
    private readonly body: HTMLTableSectionElement,
    private readonly owner: string,
    private choices: Choices,
    private closed: ClosedGroups,
    stored: CacheResult<FriendCards> | null,
  ) {
    this.rows = new Map(takeFriendRows(body).map((row) => [row.friend.handle, row]));
    this.otherRows = [...body.children].filter((row) => !row.hasAttribute('data-oc-friend'));
    this.toolbar = friendsToolbar(
      {
        choose: (change) => {
          this.choose({ ...this.choices, ...change });
          saveSettings(change).catch(() => undefined);
        },
        find: (query) => {
          this.query = query.trim();
          this.layOut();
        },
        retry: () => void this.refresh(),
        updateOrder: () => {
          this.redraw();
        },
      },
      this.stop.signal,
    );
    if (stored) this.takeCards(stored.value, stored.at);
  }

  open(): void {
    this.frame.setAttribute('data-oc-friends-table', '');
    this.frame.before(this.toolbar.element);
    this.frame.after(this.noMatch, this.foot);
    this.redraw(true);
    this.room.observe(this.frame);
    this.stars.observe(this.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
  }

  /** Takes what extension storage answered after the list was drawn, then asks Codeforces when that is old. */
  async catchUp(choices: Choices, closed: ClosedGroups, stored: CacheResult<FriendCards> | null): Promise<void> {
    if (this.stop.signal.aborted) return;
    this.closed = closed;
    this.follow(choices);
    if (stored && stored.value !== this.cards) {
      this.takeCards(stored.value, stored.at);
      this.isOrderOld = this.signature(this.arrange()) !== this.signature(this.drawn());
      this.layOut();
    }
    if (Date.now() - this.cardsAt < FRIEND_CARDS_FRESH_MS) await this.fillNewFriends();
    else await this.refresh();
  }

  /** Gives the table back to Codeforces, in Codeforces' order. */
  close(): void {
    this.stop.abort();
    this.stars.disconnect();
    this.room.disconnect();
    this.laterRows = [];
    this.body.style.removeProperty('min-height');
    this.toolbar.element.remove();
    this.foot.remove();
    this.noMatch.remove();
    this.frame.removeAttribute('data-oc-friends-table');
    this.body.style.removeProperty('--oc-friends-columns');
    if (this.body.getAttribute('style') === '') this.body.removeAttribute('style');
    const rows = [...this.rows.values()].sort((a, b) => a.friend.place - b.friend.place);
    for (const row of rows) releaseFriendRow(row);
    this.body.replaceChildren(...rows.map(({ row }) => row), ...this.otherRows);
  }

  /** Follows the saved choices, which another tab or the settings page changed. */
  follow(choices: Choices): void {
    this.choose(choices);
  }

  private choose(choices: Choices): void {
    const before = this.choices;
    if (Object.entries(choices).every(([key, value]) => before[key as keyof Choices] === value)) return;
    this.choices = choices;
    if (before.friendsPictures !== choices.friendsPictures) this.fillRows();
    this.redraw();
  }

  private async refresh(): Promise<void> {
    if (this.isLoading || !this.owner || this.rows.size === 0) return;
    this.isLoading = true;
    this.trouble = null;
    this.paintToolbar();
    try {
      const cards = await loadFriendCards(this.owner, [...this.rows.keys()]);
      this.takeCards(cards, Date.now());
    } catch {
      this.trouble = this.cardsAt ? `ratings from ${timeAgo(this.cardsAt)}` : 'profiles did not load';
    } finally {
      this.isLoading = false;
    }
    if (this.stop.signal.aborted) return;
    this.isOrderOld = this.signature(this.arrange()) !== this.signature(this.drawn());
    this.layOut();
  }

  /** A friend added since the last answer shows what this browser already knows, until the next answer. */
  private async fillNewFriends(): Promise<void> {
    const unknown = [...this.rows.keys()].filter((handle) => !this.cards[handle.toLowerCase()]);
    if (unknown.length === 0) return;
    const known = await knownCardsOf(unknown);
    if (this.stop.signal.aborted || Object.keys(known).length === 0) return;
    this.takeCards({ ...known, ...this.cards }, this.cardsAt);
    this.isOrderOld = this.signature(this.arrange()) !== this.signature(this.drawn());
    this.layOut();
  }

  private takeCards(cards: FriendCards, at: number): void {
    this.cards = cards;
    this.cardsAt = at;
    for (const row of this.rows.values())
      row.friend = { ...row.friend, card: cards[row.friend.handle.toLowerCase()] ?? null };
    this.fillRows();
  }

  private fillRows(): void {
    for (const row of this.rows.values()) fillFriendRow(row, this.choices.friendsPictures);
  }

  private arrange(): ReturnType<typeof arrangeFriends> {
    return arrangeFriends(
      [...this.rows.values()].map(({ friend }) => friend),
      {
        group: this.choices.friendsGroup,
        sort: this.choices.friendsSort,
        isReversed: this.choices.friendsSortReversed,
        ownInstitute: this.cards[this.owner.toLowerCase()]?.institute?.id ?? null,
      },
    );
  }

  /** What is on the page now, in the form `arrange` gives. */
  private drawn(): ReturnType<typeof arrangeFriends> {
    const groups = this.boxes.flatMap(({ group }) => group ?? []);
    return {
      friends: this.boxes.flatMap(({ handles }) => this.friendsOf(handles)),
      groups: groups.length > 0 ? groups : null,
    };
  }

  private signature({ friends, groups }: ReturnType<typeof arrangeFriends>): string {
    return [
      ...(groups ?? []).map(({ key, friends: { length } }) => `${key}:${String(length)}`),
      ...friends.map(({ handle }) => handle),
    ].join(' ');
  }

  private friendsOf(handles: readonly string[]): Friend[] {
    return handles.flatMap((handle) => this.rows.get(handle)?.friend ?? []);
  }

  /**
   * Draws the list: first the rows that the window shows, so a long list is there at once, then the rest after that
   * frame. The list keeps its height meanwhile, so the footer and the scroll position stay.
   */
  private redraw(isFirst = false): void {
    // Codeforces binds its star to the rows that are in the page when it is parsed, so until then none may leave.
    const keepsRows = isFirst || document.readyState === 'loading';
    // Asking for the place of the window would lay out the half parsed page.
    const end = isFirst ? screen.availHeight : window.scrollY + window.innerHeight;
    const height = keepsRows ? 0 : this.body.offsetHeight;
    this.draw(Math.ceil(end / LOWEST_LINE_PX) * this.columns(), keepsRows, isFirst);
    const later = this.laterRows;
    if (later.length > 0 && !keepsRows) this.body.style.minHeight = `${String(height)}px`;
    else this.body.style.removeProperty('min-height');
    const dressMore = (): void => {
      if (this.laterRows !== later) return;
      const rows = later.splice(0, ROWS_PER_TASK);
      this.dress(rows);
      if (!keepsRows) this.body.append(...rows);
      if (later.length > 0) {
        setTimeout(dressMore);
        return;
      }
      this.body.style.removeProperty('min-height');
      this.remember();
    };
    requestAnimationFrame(() => {
      setTimeout(dressMore);
    });
  }

  private dress(rows: readonly Element[]): void {
    for (const row of rows) {
      const friend = this.rows.get((row as HTMLElement).dataset.ocFriend ?? '');
      if (friend && !friend.parts) dressFriendRow(friend, this.choices.friendsPictures);
    }
  }

  /** Keeps the choices and the height for the first frame of the next visit. */
  private remember(): void {
    const content = this.frame.parentElement;
    if (!content || this.query || this.laterRows.length > 0 || this.stop.signal.aborted) return;
    rememberVisit({ choices: this.choices, height: content.offsetHeight });
  }

  /** Computes the order and the groups, and puts the rows in that order. Rows after `atOnce` visible ones wait. */
  private draw(atOnce: number, keepsRows: boolean, isFirst: boolean): void {
    const { friends, groups } = this.arrange();
    const isList = this.choices.friendsView === 'list';
    this.boxes = groups
      ? groups.map((group) => ({
          group,
          handles: group.friends.map(({ handle }) => handle),
          box: groupBox(group, () => {
            this.toggle(group.key);
          }),
        }))
      : [{ group: null, handles: friends.map(({ handle }) => handle), box: plainBox(isList) }];
    this.isOrderOld = false;
    for (const { group, handles } of this.boxes)
      for (const handle of handles)
        this.rows.get(handle)?.row.toggleAttribute('data-oc-friend-mixed', group?.isMixed ?? false);
    setAttribute(this.root, 'data-oc-friends-view', this.choices.friendsView);
    setAttribute(this.root, 'data-oc-friends-group', groups ? this.choices.friendsGroup : 'none');
    this.layOut();
    const rows = [
      ...(groups && isList ? [labelsRow()] : []),
      ...this.boxes.flatMap(({ box, handles }) => [
        box.row,
        ...handles.flatMap((handle) => this.rows.get(handle)?.row ?? []),
      ]),
      ...this.otherRows,
    ];
    let visible = 0;
    const end = rows.findIndex((row) => !row.hasAttribute('data-oc-friend-hidden') && ++visible > atOnce);
    this.laterRows = end < 0 ? [] : rows.slice(end);
    const atOnceRows = end < 0 ? rows : rows.slice(0, end);
    this.dress(atOnceRows);
    const isInPlace = isFirst && !groups && friends.every(({ place }, at) => place >= (friends[at - 1]?.place ?? 0));
    if (isInPlace) this.body.prepend(...this.boxes.map(({ box }) => box.row));
    else this.body.replaceChildren(...(keepsRows ? rows : atOnceRows));
    this.toolbar.paintChoices(this.choices);
  }

  private columns(): number {
    return this.choices.friendsView === 'list' ? 1 : (this.gridColumns ?? 1);
  }

  /** Shows and hides rows for Find and the closed groups, and sizes each box. Moves no row. */
  private layOut(): void {
    const columns = this.columns();
    const closed = this.closed[this.choices.friendsGroup] ?? [];
    this.body.style.setProperty('--oc-friends-columns', String(columns));
    let matching = 0;
    for (const { box, group, handles } of this.boxes) {
      const rows = handles.flatMap((handle) => this.rows.get(handle) ?? []);
      const shown = this.query ? rows.filter(({ friend }) => matchesQuery(searchTextOf(friend), this.query)) : rows;
      matching += shown.length;
      // A search opens every group, so that nobody it finds stays hidden.
      const isClosed = group !== null && !this.query && closed.includes(group.key);
      const visible = new Set(isClosed ? [] : shown);
      for (const row of rows) if (!visible.has(row)) row.row.setAttribute('data-oc-friend-hidden', '');
      let index = 0;
      const hasHead = group !== null || this.choices.friendsView === 'list';
      for (const { row } of visible) {
        row.removeAttribute('data-oc-friend-hidden');
        setAttribute(row, 'data-oc-friend-corners', cornersOf(index, visible.size, columns, hasHead) || null);
        row.toggleAttribute('data-oc-friend-last-column', index % columns === columns - 1);
        index++;
      }
      box.row.style.setProperty('--oc-friends-rows', String(Math.ceil(visible.size / columns)));
      box.row.toggleAttribute('data-oc-friend-hidden', shown.length === 0);
      box.paint(
        rows.map(({ friend }) => friend),
        shown.length,
        isClosed,
      );
    }
    this.noMatch.hidden = matching > 0;
    this.noMatch.textContent = matching > 0 ? '' : `No friend matches "${this.query}".`;
    this.paintToolbar(matching);
  }

  private matching = 0;

  private paintToolbar(matching = this.matching): void {
    this.matching = matching;
    const { trouble, isOrderOld } = this;
    this.toolbar.paintState({ total: this.rows.size, matching, trouble, isOrderOld });
  }

  private toggle(key: string): void {
    const grouping = this.choices.friendsGroup;
    const change = (stored: ClosedGroups = {}, isClosing: boolean): ClosedGroups => ({
      ...stored,
      [grouping]: [...(stored[grouping] ?? []).filter((closed) => closed !== key), ...(isClosing ? [key] : [])],
    });
    const isClosing = !(this.closed[grouping] ?? []).includes(key);
    this.closed = change(this.closed, isClosing);
    this.layOut();
    this.remember();
    if (isExtensionGone()) return;
    void updateStoredValue<ClosedGroups>(STORAGE_KEYS.closedFriendGroups, (stored) => change(stored, isClosing));
  }

  /** Codeforces shows a grey star in place of its own after it removed a friend; the row then says so. */
  private followStars(records: readonly MutationRecord[]): void {
    const changed = new Set(
      records.flatMap(({ target, addedNodes }) =>
        [target, ...addedNodes].some((node) => node instanceof Element && node.matches('img.friendStar'))
          ? ((target as Element).closest<HTMLElement>('tr[data-oc-friend]') ?? [])
          : [],
      ),
    );
    for (const row of changed) {
      const greyStar = row.querySelector<HTMLElement>('img.addFriend');
      const isRemoved = greyStar !== null && greyStar.style.display !== 'none';
      if (row.hasAttribute('data-oc-friend-removed') === isRemoved) continue;
      row.toggleAttribute('data-oc-friend-removed', isRemoved);
      friendStore.setFriend(row.dataset.ocFriend ?? '', !isRemoved);
    }
  }
}
