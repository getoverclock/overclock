import { readCodeforcesPage } from '../../page-read';
import type { AskedBy } from '../../request-pace';
import { currentHandle } from '../../session';
import { hasAccountChanged } from '../../signed-in-account';

/** How long the friend list stays fresh before one new read of the friends page. */
export const FRIEND_LIST_LIFE_MS = 6 * 60 * 60 * 1000;
/** A read that started this recently in another tab counts as running, so two tabs never read at once. */
const READ_IN_FLIGHT_MS = 60 * 1000;
/** After a read that failed (Codeforces down, a challenge page) the next one waits this long, in every tab. */
export const FRIEND_READ_RETRY_MS = 60 * 60 * 1000;
const STORAGE_KEY = 'oc-friend-list';
/** Held through the first read, because two tabs that open at once may not see each other's storage yet. */
const FIRST_READ_LOCK = 'overclock-first-friend-list';

/** The signed-in user's friend list as the page's localStorage keeps it, shared by every Codeforces tab. */
interface StoredFriendList {
  readonly owner: string;
  /** 0 when no read has succeeded yet, so `handles` says nothing. */
  readonly readAt: number;
  /** As Codeforces writes them, capitals included. */
  readonly handles: readonly string[];
  readonly readStartedAt?: number;
  readonly failedAt?: number;
}

type Listener = () => void;

/** Handles as Codeforces writes them, by lower-case handle. */
const byLowerCase = (handles: readonly string[]): ReadonlyMap<string, string> =>
  new Map(handles.map((handle) => [handle.toLowerCase(), handle]));

/** The handle links in the table of a friends page, not in its header or sidebar. */
export function friendHandlesOf(page: ParentNode): string[] {
  const links = page.querySelectorAll('#pageContent .datatable a.rated-user, #pageContent table a.rated-user');
  return [...new Set([...links].map((link) => link.textContent.trim()).filter(Boolean))];
}

/**
 * Reads the handles from the friends page HTML; null when the page has no friends table. Throws when the header names
 * another person than `owner`, who signed in while the read was on its way.
 */
export function friendHandlesFromPage(html: string, owner = ''): string[] | null {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const reader = currentHandle(page).toLowerCase();
  if (owner && reader && reader !== owner) throw new Error('/friends answered for another account');
  return page.querySelector('#pageContent .datatable') && friendHandlesOf(page);
}

/**
 * The one friend list every handle on the page reads. It lives in the page's localStorage under the signed-in
 * handle, is read from the friends page at most once per {@link FRIEND_LIST_LIFE_MS} across all tabs, and changes
 * at once after an add or a remove. No list (signed out, or not read yet) means no friend marks.
 */
export class FriendStore {
  private owner = '';
  private friends: ReadonlyMap<string, string> | null = null;
  /** Adds and removes since the read that runs now started: its page may be older than they are. */
  private changedDuringRead: Map<string, { readonly handle: string; readonly friend: boolean }> | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly storage: Storage,
    private readonly readFriendsPage: (askedBy: Extract<AskedBy, 'view' | 'background'>) => Promise<string>,
    private readonly now: () => number = Date.now,
  ) {
    const saved = this.storedFor(null);
    if (saved) {
      this.owner = saved.owner;
      this.friends = byLowerCase(saved.handles);
    }
  }

  /**
   * Starts the store for `owner` (empty when signed out) and reads the friends page when the list is stale. `shown` is
   * the list of the friends page itself when that is the open page, so it needs no read.
   */
  async start(owner: string, shown: readonly string[] | null = null): Promise<void> {
    const before = this.friends;
    const primedOwner = this.owner;
    this.owner = owner.toLowerCase();
    const saved = this.owner ? this.savedFor(this.owner) : null;
    const stored = saved?.readAt ? saved : null;
    this.friends = stored ? byLowerCase(stored.handles) : null;
    const unchanged = primedOwner === this.owner && (before === null) === (this.friends === null);
    if (!unchanged) this.emit();
    if (!this.owner) return;
    if (shown) {
      this.takeList(shown);
      return;
    }
    const now = this.now();
    // A time ahead of now comes from before the clock was set back.
    const isWithin = (at: number | undefined, ms: number): boolean => at !== undefined && at <= now && now - at < ms;
    const fresh = isWithin(stored?.readAt, FRIEND_LIST_LIFE_MS);
    const reading = isWithin(saved?.readStartedAt, READ_IN_FLIGHT_MS);
    const failed = isWithin(saved?.failedAt, FRIEND_READ_RETRY_MS);
    if (fresh || reading || failed) return;
    if (saved) {
      await this.read();
      return;
    }
    const { locks } = navigator as { locks?: LockManager };
    if (!locks) await this.read();
    else
      await locks.request(FIRST_READ_LOCK, { ifAvailable: true }, async (lock) => {
        if (lock && !this.savedFor(this.owner)) await this.read();
      });
  }

  /**
   * Reads the friends page. The first read of a person counts as a part of the page on the screen, whose stars wait for
   * it (D309). Every later one, also after a first one that failed, waits in the background.
   */
  private async read(): Promise<void> {
    const saved = this.savedFor(this.owner);
    this.write({
      owner: this.owner,
      readAt: saved?.readAt ?? 0,
      handles: saved?.handles ?? [],
      readStartedAt: this.now(),
    });
    // A list that cannot be stored would be a first one on every page.
    const isFirst = !saved && this.savedFor(this.owner) !== null;
    const changes = (this.changedDuringRead = new Map<string, { handle: string; friend: boolean }>());
    try {
      const listed = friendHandlesFromPage(await this.readFriendsPage(isFirst ? 'view' : 'background'), this.owner);
      // An error page can answer in place of the list, and it must not remove everybody.
      if (!listed && this.savedFor(this.owner)?.handles.length) throw new Error('/friends has no friends table');
      const read = new Map(byLowerCase(listed ?? []));
      for (const [key, { handle, friend }] of changes) {
        if (friend) read.set(key, handle);
        else read.delete(key);
      }
      this.takeList([...read.values()]);
    } catch {
      // A friend added while the read ran stays.
      const latest = this.savedFor(this.owner);
      this.write({
        owner: this.owner,
        readAt: latest?.readAt ?? 0,
        handles: latest?.handles ?? [],
        failedAt: this.now(),
      });
    } finally {
      this.changedDuringRead = null;
    }
  }

  /** Takes the whole list as Codeforces just sent it, from a read or from the friends page the person has open. */
  takeList(handles: readonly string[]): void {
    if (!this.owner) return;
    this.write({ owner: this.owner, readAt: this.now(), handles });
    this.adopt(handles);
  }

  /** True when the list is known, so a handle without a mark is known not to be a friend. */
  get known(): boolean {
    return this.friends !== null;
  }

  /** The signed-in user's handle, lower case; empty when signed out. */
  get ownerHandle(): string {
    return this.owner;
  }

  /** The friends' handles, lower case; empty while the list is not known. */
  get handles(): readonly string[] {
    return [...(this.friends?.keys() ?? [])];
  }

  /** The friends' handles as Codeforces writes them; empty while the list is not known. */
  get writtenHandles(): readonly string[] {
    return [...(this.friends?.values() ?? [])];
  }

  isFriend(handle: string): boolean {
    return this.friends?.has(handle.toLowerCase()) ?? false;
  }

  /** Records an add or a remove that Codeforces confirmed, for every handle on this page and in other tabs. */
  setFriend(handle: string, friend: boolean): void {
    const key = handle.toLowerCase();
    this.changedDuringRead?.set(key, { handle, friend });
    if (!this.owner || !this.friends || !key || this.friends.has(key) === friend) return;
    const stored = this.stored();
    const next = new Map(this.friends);
    if (friend) next.set(key, handle);
    else next.delete(key);
    this.friends = next;
    this.write({
      ...stored,
      owner: this.owner,
      readAt: stored?.readAt ?? this.now(),
      handles: [...next.values()],
    });
    this.emit();
  }

  /** Calls `listener` after every change of the list. Returns a function that stops it. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Takes a change another tab wrote. */
  readOtherTab(key: string | null): void {
    if (key !== STORAGE_KEY || !this.owner) return;
    const stored = this.stored();
    if (stored) this.adopt(stored.handles);
  }

  /** Tells the listeners only when somebody came or went: another tab also writes when it starts a read. */
  private adopt(handles: readonly string[]): void {
    const next = byLowerCase(handles);
    const same = this.friends?.size === next.size && [...next.keys()].every((key) => this.friends?.has(key));
    this.friends = next;
    if (!same) this.emit();
  }

  private stored(): StoredFriendList | null {
    return this.storedFor(this.owner);
  }

  /** The saved list of `owner`, or of whoever saved it when `owner` is null (before the header is parsed). */
  private storedFor(owner: string | null): StoredFriendList | null {
    const saved = this.savedFor(owner);
    return saved?.readAt ? saved : null;
  }

  /** Like `storedFor`, also when no read has succeeded yet. */
  private savedFor(owner: string | null): StoredFriendList | null {
    try {
      const value = JSON.parse(this.storage.getItem(STORAGE_KEY) ?? 'null') as StoredFriendList | null;
      if (!value || !Array.isArray(value.handles) || typeof value.owner !== 'string') return null;
      return owner === null || value.owner === owner ? value : null;
    } catch {
      return null;
    }
  }

  private write(value: StoredFriendList): void {
    // There is one list for all tabs, and by now it belongs to the next person.
    if (hasAccountChanged()) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch {
      // A full or blocked localStorage only costs the cross-tab copy.
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

/** The page's one friend store, read from the friends page with the user's session. */
export const friendStore = new FriendStore(globalThis.localStorage, (askedBy) =>
  readCodeforcesPage('/friends', 'id="pageContent"', { askedBy }),
);
