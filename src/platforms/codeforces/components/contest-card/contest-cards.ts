import { el } from '@/core/dom/create-element';
import { dayAndClock } from '@/core/format/time';
import { addPastRow, followNextLine } from '@/platforms/codeforces/components/contest-grid';
import { countdownSeconds } from '@/platforms/codeforces/contest-clock';
import { parseContestName } from '@/platforms/codeforces/contest-name';
import {
  contestsHeld,
  contestsLayout,
  contestsRunning,
  drawsContestCards,
  isOnlyContestList,
  isShortContestList,
  onContestsLayoutChanged,
  readContestList,
} from '@/platforms/codeforces/contests-layout';
import {
  contestPlans,
  registeredContests,
  rememberContestPlans,
  rememberRegistrations,
} from '@/platforms/codeforces/my-contests';
import { knownOwnRating } from '@/platforms/codeforces/own-rating';

import { type ContestFacts, type ContestPhase, lengthMinutes, shortLength, unratedAllowedNote } from './contest-facts';
import { type ContestMosaic, contestMosaic } from './contest-mosaic';
import { countdown, startCountdowns } from './countdown';
import { contestEmblem } from './emblem';
import { contestChips, contestHero, type NextContests, nextContests, registrationDeadline, titleWords } from './hero';
import { largeCards, nextRows } from './large-cards';
import { fitWriters, writersLine } from './writers';

export type Undo = () => void;

/** The marked parts of one contest row, as the contest-rows adapter leaves them. */
export interface ContestRowParts {
  readonly row: HTMLElement;
  readonly past: boolean;
  /** The name, a link when the contest can be entered. */
  readonly nameLink: HTMLElement;
  /** The block that holds the name and the writers. */
  readonly title: HTMLElement;
  /** The writers' handle links; absent from the page when no writer is announced. */
  readonly writers: HTMLElement;
  readonly length: HTMLElement;
  readonly count: HTMLElement;
  readonly state: HTMLElement;
  readonly action: HTMLElement;
  readonly running: boolean;
  readonly day: string;
  readonly clock: string;
  /** The start as `2026-12-22T17:35:00`, in the browser's zone. */
  readonly iso: string;
}

const HEAD_WORDS = {
  upcoming: { name: 'Contest', state: 'Starts in' },
  past: { name: 'Contest', count: 'Took part', state: 'You' },
  mixed: { name: 'Contest' },
} as const;

const RUNNING_WORDS = { all: 'Time left', some: 'Time' } as const;

const waiting: { parts: ContestRowParts; undo: Undo[] }[] = [];
const factsOfRow = new WeakMap<Element, ContestFacts>();
/** What the state cell said before Overclock wrote its own time left into it. */
const stateWordsOfRow = new WeakMap<Element, string>();
const drawnListeners = new Set<() => void>();
const rowsInHero = new WeakSet<Element>();
const followedTables = new WeakSet<Element>();
/** The cards of Board, once the last upcoming contest is read. */
const mosaics = new WeakMap<Element, ContestMosaic>();
const rowSyncs = new Set<() => void>();
const syncRows = (): void => {
  for (const sync of rowSyncs) sync();
};
/** The list starts with this many contests that have not started, so the past contests are on the first screen. */
const FIRST_UPCOMING = 5;
const NOT_STARTED: ReadonlySet<ContestPhase> = new Set(['waiting', 'open', 'registered', 'closed', 'other']);
let showsAll = false;
let followingLayout = false;
let announcement: ReturnType<typeof setTimeout> | undefined;

/** Calls `listener` a moment after rows were drawn as cards, once for all rows of the page. */
export function onContestCardsDrawn(listener: () => void): void {
  drawnListeners.add(listener);
}

function announceDrawn(): void {
  announcement ??= setTimeout(() => {
    announcement = undefined;
    for (const listener of drawnListeners) listener();
  });
}

function add(parent: Element, node: Node, before: Node | null, undo: Undo[]): void {
  parent.insertBefore(node, before);
  undo.push(() => {
    (node as ChildNode).remove();
  });
}

function setAttribute(node: Element, name: string, value: string, undo: Undo[]): void {
  const before = node.getAttribute(name);
  node.setAttribute(name, value);
  undo.push(() => {
    if (before === null) node.removeAttribute(name);
    else node.setAttribute(name, before);
  });
}

type Words = string | (string | HTMLElement)[];

function replaceWords(
  nodes: readonly ChildNode[],
  words: Words,
  classes: { readonly native: string; readonly own: string },
  undo: Undo[],
): void {
  const [first] = nodes;
  if (!first?.parentNode) return;
  const native = el('span', { class: classes.native });
  first.before(native);
  native.append(...nodes);
  const own = el('span', { class: classes.own }, words);
  native.after(own);
  undo.push(() => {
    own.remove();
    native.replaceWith(...native.childNodes);
  });
}

/** Keeps `nodes`, Codeforces' words, for the Table layout and adds `words` for the others. */
function reword(nodes: readonly ChildNode[], words: Words, undo: Undo[]): void {
  replaceWords(nodes, words, { native: 'oc-contest-full', own: 'oc-contest-part' }, undo);
}

/** Puts `words` in place of `nodes` in every layout: times and registration read the same in all of them. */
function rewordEverywhere(nodes: readonly ChildNode[], words: Words, undo: Undo[]): void {
  replaceWords(nodes, words, { native: 'oc-contest-native', own: 'oc-contest-words' }, undo);
}

const nativeText = (cell: Element): string => (cell.querySelector('.oc-contest-native') ?? cell).textContent;

const textNodes = (parent: Element): Text[] =>
  [...parent.childNodes].filter((node): node is Text => node instanceof Text && Boolean(node.nodeValue?.trim()));

function secondsLeft(countdown: Element | null): number | null {
  if (!countdown) return null;
  return countdownSeconds(countdown.textContent, countdown.querySelector('[title]')?.getAttribute('title') ?? null);
}

/**
 * True for a contest that has not started. Its countdown carries `noRedirection` in every interface language; the
 * countdown of a running contest leads to the results instead. The open hacking phase after a round has the attribute
 * too, but only a contest that has started has a link to enter it.
 */
const isBeforeStart = ({ past, running, nameLink, state }: ContestRowParts, stateWords: string): boolean =>
  !past &&
  !running &&
  nameLink.localName !== 'a' &&
  (/^(?:before start|до начала)$/i.test(stateWords) || state.querySelector('.countdown[noredirection]') !== null);

/** What the state cell says besides its countdown, its links and the solved count that arrives later. */
function wordsOf(state: HTMLElement): string {
  const copy = state.cloneNode(true) as HTMLElement;
  for (const node of copy.querySelectorAll('a, .countdown, .notice, [data-oc-contest-stars]')) node.remove();
  return copy.textContent.replace(/\s+/g, ' ').trim();
}

function phaseOf({ past, running, nameLink, action }: ContestRowParts, stateWords: string): ContestPhase {
  if (running) return 'running';
  if (/system test|системн\S* тест/i.test(stateWords)) return 'testing';
  if (past) return 'finished';
  if (nameLink.localName === 'a') return 'after';
  if (action.querySelector('[data-oc-contest-registered]')) return 'registered';
  if (action.querySelector('[data-oc-contest-act="register"]')) return 'open';
  if (action.querySelector('[data-oc-contest-waits]')) return 'waiting';
  return /registration\b.*\b(?:closed|finished|over)\b|регистрация.*(?:закрыта|завершена|окончена)/i.test(
    action.textContent,
  )
    ? 'closed'
    : 'other';
}

/** The nodes of the action cell that speak about registration: not the count, a line break or a note. */
function ownAction(action: HTMLElement): Node[] {
  const holder = action.querySelector(':scope > [data-oc-contest-actions]') ?? action;
  return [...holder.childNodes].filter((node) =>
    node instanceof Element
      ? !node.matches('br, [data-oc-contest-note], [data-oc-contest-act="hidden"]')
      : Boolean(node.nodeValue?.trim()),
  );
}

const contestStandings = (id: number): string => `/contest/${String(id)}/standings`;

function readFacts(parts: ContestRowParts, stateWords: string): ContestFacts {
  const { row, nameLink, writers, length, count, state, action } = parts;
  const id = Number(row.dataset.contestid);
  const phase = phaseOf(parts, stateWords);
  const people = count.querySelector<HTMLAnchorElement>('a.contestParticipantCountLinkMargin');
  const now = Date.now();
  // The page's own countdowns, not its dates: they stay right when this computer's clock is wrong.
  const at = (holder: Element, selector: string): number | null => {
    const seconds = secondsLeft(holder.querySelector(selector));
    return seconds === null ? null : now + seconds * 1000;
  };
  const minutes = lengthMinutes(nativeText(length));
  const lengthMs = minutes === null ? null : minutes * 60_000;
  const marked = parts.past ? null : at(state, '.countdown');
  const ahead = isBeforeStart(parts, stateWords);
  const startsAt =
    marked === null ? null : ahead ? marked : parts.running && lengthMs !== null ? marked - lengthMs : null;
  const registerLink = action.querySelector('a[href^="/contestRegistration/"]');
  const standings = action.querySelector('[data-oc-contest-act="standings"]');
  return {
    id,
    name: parseContestName(nameLink.textContent),
    phase,
    registered:
      !parts.past &&
      (action.querySelector('[data-oc-contest-registered]') !== null ||
        (parts.running && !registerLink && registeredContests().has(id))),
    day: parts.day,
    clock: parts.clock,
    length: shortLength(nativeText(length)),
    people: people?.textContent.replace(/\u00a0/g, ' ').trim() ?? '',
    peopleHref: people?.getAttribute('href') ?? null,
    writers: [...writers.querySelectorAll<HTMLAnchorElement>('a.rated-user')],
    registerHref: registerLink?.getAttribute('href') ?? null,
    ownAction: phase === 'closed' || phase === 'other' ? ownAction(action) : [],
    startsAt,
    endsAt: startsAt === null || lengthMs === null ? null : startsAt + lengthMs,
    opensAt: phase === 'waiting' ? at(action, '[data-oc-contest-opens] .countdown') : null,
    closesAt: registerLink ? at(action, '[data-oc-contest-note] .countdown') : null,
    stateWords,
    stateEndsAt: phase === 'after' ? marked : null,
    standings: standings && {
      words: (standings.getAttribute('aria-label') ?? standings.textContent).trim(),
      href: standings.getAttribute('href') ?? contestStandings(id),
    },
    virtualHref: action.querySelector('[data-oc-contest-act="virtual"]')?.getAttribute('href') ?? null,
    extraRegistration:
      action.querySelector('[data-oc-contest-note] i[title]')?.getAttribute('title')?.replace(/\s+/g, ' ').trim() ??
      null,
  };
}

function metaFact(name: string, content: Node | string): HTMLElement {
  return el('span', { class: `oc-contest-meta__fact oc-contest-meta__${name}` }, [
    el('span', { class: 'oc-contest-meta__dot' }, ' · '),
    content,
  ]);
}

function metaLine(facts: ContestFacts, past: boolean): HTMLElement {
  const unratedAllowed = unratedAllowedNote(facts.id);
  return el('div', { class: 'oc-contest-meta oc-contest-part' }, [
    el('span', { class: 'oc-contest-meta__when' }, [
      el('span', { class: 'oc-contest-meta__fact' }, facts.day),
      metaFact('clock', facts.clock),
      metaFact('length', facts.length),
      past ? el('span', { class: 'oc-contest-meta__rank' }) : null,
    ]),
    el('span', { class: 'oc-contest-meta__who' }, [
      facts.people
        ? metaFact(
            'people',
            el('a', { href: facts.peopleHref }, `${facts.people} ${past ? 'took part' : 'registered'}`),
          )
        : null,
      unratedAllowed ? metaFact('unrated', unratedAllowed) : null,
    ]),
  ]);
}

/** Writes "Unrated allowed" into the row and the card that were drawn before Codeforces' script added it. */
export function addUnratedAllowed(note: HTMLElement): void {
  const row = note.closest<HTMLElement>('tr[data-contestid]');
  const words = note.textContent.trim();
  const line = row?.querySelector('.oc-contest-meta__who');
  if (line && !line.querySelector('.oc-contest-meta__unrated')) line.append(metaFact('unrated', words));
  const card = document.querySelector(
    `.oc-contest-tile[data-contest="${row?.dataset.contestid ?? ''}"] .oc-contest-tile__meta`,
  );
  if (card && !card.querySelector('.oc-contest-tile__unrated'))
    card.append(el('span', { class: 'oc-contest-tile__unrated' }, words));
}

/** The words about registration, the same in every layout. */
function writeAction({ row, action }: ContestRowParts, facts: ContestFacts, undo: Undo[]): void {
  setAttribute(row, 'data-oc-contest-phase', facts.phase, undo);
  setAttribute(action, 'data-oc-contest-phase', facts.phase, undo);
  const actions = action.querySelector<HTMLElement>(':scope > [data-oc-contest-actions]');
  const registered = actions?.querySelector<HTMLElement>('[data-oc-contest-registered]');
  if (registered) rewordEverywhere([...registered.childNodes], 'Registered', undo);
  const opens = actions?.querySelector<HTMLElement>('[data-oc-contest-opens]');
  const deadline = registrationDeadline(facts);
  if (opens && facts.phase === 'waiting') {
    if (deadline) rewordEverywhere([...opens.childNodes], [deadline], undo);
    else rewordEverywhere(textNodes(opens), 'Registration opens in ', undo);
  }
  const standings = actions?.querySelector<HTMLElement>('[data-oc-contest-act="standings"]');
  if (standings && facts.phase === 'running') {
    setAttribute(standings, 'aria-label', standings.textContent.trim(), undo);
    rewordEverywhere(textNodes(standings), 'Standings', undo);
  }
  const register = actions?.querySelector<HTMLElement>('a[href^="/contestRegistration/"]');
  if (!register) return;
  if (facts.phase === 'running')
    rewordEverywhere(textNodes(register), deadline ? 'Register' : 'Registration open', undo);
  for (const note of action.querySelectorAll<HTMLElement>(':scope > [data-oc-contest-note]')) {
    if (note.querySelector('.countdown')) {
      if (deadline) rewordEverywhere([...note.childNodes], [deadline], undo);
    } else if (note.querySelector('i[title]')) {
      // The site's own help mark stays and says it on a click. The words took a line of their own in every row.
      rewordEverywhere(textNodes(note), '', undo);
    }
  }
}

/** The time left until the start or the end. Codeforces rounds it to "3 days" and lets it rest at 00:00:00. */
function writeTimeLeft({ state }: ContestRowParts, facts: ContestFacts, undo: Undo[]): void {
  const native = state.querySelector('.countdown');
  const isRunning = facts.phase === 'running';
  const until = isRunning ? facts.endsAt : facts.phase === 'after' ? facts.stateEndsAt : facts.startsAt;
  if (!native || until === null || until <= Date.now()) return;
  const left = countdown(
    until,
    () => {
      if (facts.phase === 'after') {
        left.replaceWith('finished');
        return;
      }
      setAttribute(state, 'data-oc-contest-said', '', undo);
      left.replaceWith(
        el(
          'a',
          { href: `/contest/${String(facts.id)}${isRunning ? '/standings' : ''}`, class: 'oc-contest-left' },
          isRunning ? 'Finished' : 'Started',
        ),
      );
    },
    { class: 'oc-contest-left' },
  );
  rewordEverywhere([native], [left], undo);
}

function drawState(parts: ContestRowParts, facts: ContestFacts, stateWords: string, undo: Undo[]): void {
  const { state, past } = parts;
  setAttribute(state, 'data-oc-contest-phase', facts.phase, undo);
  if (facts.phase === 'testing') {
    const percent = /(\d+)\s*%/.exec(stateWords)?.[1];
    const words = stateWords.replace(/[\s:,(]*\d+\s*%\)?/, '').trim() || 'System testing';
    add(
      state,
      el(
        'div',
        {
          class: 'oc-contest-testing oc-contest-part',
          title: 'Final tests are running. Results can still change.',
        },
        [el('b', null, words), percent ? el('span', { class: 'oc-contest-quiet' }, `${percent}% judged`) : null],
      ),
      null,
      undo,
    );
    return;
  }
  const known =
    facts.phase === 'running' || (isBeforeStart(parts, stateWords) && state.querySelector('.countdown') !== null);
  const ownWords = [...state.querySelectorAll('[data-oc-contest-label="over"]')].map((words) =>
    words.textContent.trim(),
  );
  const said = known ? ownWords.join(' ') : stateWords;
  if (said && state.querySelector('[data-oc-contest-label]')) {
    setAttribute(state, 'data-oc-contest-said', '', undo);
    add(state, el('div', { class: 'oc-contest-said oc-contest-part' }, said), state.firstChild, undo);
  }
  if (past) {
    add(
      state,
      el('div', { class: 'oc-contest-result oc-contest-part', 'data-contest': state.parentElement?.dataset.contestid }),
      state.firstChild,
      undo,
    );
  }
}

/** Table parts laid out as a grid lose their table meaning in the accessibility tree, so it is written out. */
function writeRoles(row: HTMLElement, undo: Undo[]): void {
  setAttribute(row, 'role', 'row', undo);
  for (const cell of row.children) setAttribute(cell, 'role', cell.localName === 'th' ? 'columnheader' : 'cell', undo);
}

/**
 * Says whether the list is drawn as rows or as cards: Board has cards for the upcoming contests only. They are drawn from
 * the rows that would show, so the fold and the site's filter decide about both (D252).
 *
 * Folds the upcoming contests after the first ones behind a button. A contest that runs or that the user registered for
 * always shows. Grid folds the whole list itself, so there every row shows once it is open.
 *
 * Keeps the rows right while the site's filter works. The filter writes an inline `display` on every row and remembers
 * the one of the layout it first ran in, which would break the next layout, so any value but "none" goes. The rows the
 * hero shows leave the list, and come back while the filter field holds text, so a search still finds them. The filter
 * stops its key events and clears the field without one, so the rows' style is watched instead.
 */
function followFilter(table: HTMLElement, undo: Undo[]): void {
  if (followedTables.has(table)) return;
  followedTables.add(table);
  const list = table.closest<HTMLElement>('.datatable') ?? table;
  const upcoming = table.dataset.ocContestTable === 'upcoming';
  // The page of chosen contests shows every one that was asked for.
  const canFold = upcoming && !isOnlyContestList(table);
  const rows = (): NodeListOf<HTMLElement> => table.querySelectorAll('tr[data-contestid]');
  const sync = (): void => {
    list.dataset.ocContestForm = upcoming && contestsLayout() === 'board' ? 'cards' : 'rows';
    const isSearched = Boolean(list.querySelector<HTMLInputElement>('.filter input')?.value);
    const folds = canFold && !showsAll && !isSearched && contestsLayout() !== 'grid';
    let ahead = 0;
    let later = 0;
    let outside = 0;
    const shown: ContestFacts[] = [];
    for (const row of rows()) {
      const inHero = contestsLayout() === 'lineup' && !isSearched && rowsInHero.has(row);
      row.toggleAttribute('data-oc-contest-in-hero', inHero);
      if (!inHero) outside++;
      if (row.style.display && row.style.display !== 'none') row.style.removeProperty('display');
      const facts = factsOfRow.get(row);
      const isAhead = facts !== undefined && NOT_STARTED.has(facts.phase);
      if (isAhead) ahead++;
      const isLater = folds && isAhead && ahead > FIRST_UPCOMING && !facts.registered && !inHero;
      row.toggleAttribute('data-oc-contest-later', isLater);
      if (isLater) later++;
      if (facts && !isLater && row.style.display !== 'none') shown.push(facts);
    }
    // A head and a frame around no row say nothing.
    list.toggleAttribute('data-oc-contest-all-in-hero', outside === 0 && rows().length > 0);
    if (contestsLayout() === 'board') mosaics.get(table)?.show(shown);
    const more = list.querySelector<HTMLElement>('.oc-contest-show-more');
    if (!more) return;
    more.hidden = later === 0;
    more.textContent = `Show ${String(later)} more`;
  };
  const observer = new MutationObserver(sync);
  observer.observe(table, { subtree: true, attributes: true, attributeFilter: ['style'] });
  // Before the filter's own key handler, so it never sees the hidden rows.
  list.addEventListener('input', sync);
  rowSyncs.add(sync);
  sync();
  undo.push(() => {
    followedTables.delete(table);
    observer.disconnect();
    list.removeEventListener('input', sync);
    rowSyncs.delete(sync);
    for (const row of rows()) {
      row.removeAttribute('data-oc-contest-in-hero');
      row.removeAttribute('data-oc-contest-later');
    }
    delete list.dataset.ocContestForm;
    list.removeAttribute('data-oc-contest-all-in-hero');
  });
}

function drawTableOnce(parts: ContestRowParts, undo: Undo[]): void {
  const table = parts.row.closest<HTMLElement>('table');
  if (!table || table.hasAttribute('role')) return;
  setAttribute(table, 'role', 'table', undo);
  followFilter(table, undo);
  const head = table.querySelector('tr');
  if (!head || head === parts.row) return;
  writeRoles(head, undo);
  const held = contestsHeld(table);
  const running = contestsRunning(table);
  const words: Partial<Record<string, string>> = {
    ...HEAD_WORDS[held],
    ...(held === 'upcoming' && running !== 'none' ? { state: RUNNING_WORDS[running] } : {}),
  };
  for (const cell of head.children) {
    const short = words[cell.getAttribute('data-oc-contest-head') ?? ''];
    if (short) reword(textNodes(cell), short, undo);
  }
  const total = table.querySelectorAll('tr[data-contestid]').length;
  const label = table.closest('.datatable')?.querySelector('[data-oc-table-caption]');
  if (!label?.parentElement) return;
  const note =
    parts.past && total >= 100 ? `${String(total)} per page` : `${String(total)} contest${total === 1 ? '' : 's'}`;
  add(label.parentElement, el('span', { class: 'oc-contest-total oc-contest-part' }, note), label.nextSibling, undo);
}

/** Puts the hero in the place of `node` and draws it again when a time in it reaches zero, while it is on the page. */
function putHero(node: ChildNode, next: NextContests, rating: number | null): void {
  const hero = contestHero(next, rating, () => {
    if (hero?.isConnected) putHero(hero, next, rating);
  });
  if (hero) node.replaceWith(hero);
  startCountdowns();
}

/** On a page with one list the round that runs comes first, also for a person who is not registered for it. */
function runningContest(facts: readonly ContestFacts[]): NextContests | null {
  const running = facts.filter(({ phase, day }) => phase === 'running' && day);
  const first = running.find(({ registered }) => registered) ?? running[0];
  return first ? { group: [first], reason: 'running' } : null;
}

/**
 * Draws the hero over the upcoming list and takes its rows out of the list. The choice holds until the page is left: on
 * the first visit the user's rating arrives after the first paint, and another contest would move the whole list.
 */
function drawHero(lastRow: HTMLElement, undo: Undo[]): void {
  const table = lastRow.closest('table');
  const holder = table?.parentElement;
  if (!table || !holder?.parentElement) return;
  const rows = [...table.querySelectorAll('tr[data-contestid]')];
  const facts = rows.flatMap((row) => factsOfRow.get(row) ?? []);
  const rating = knownOwnRating();
  const next = isOnlyContestList(table) ? runningContest(facts) : nextContests(facts, rating);
  if (next) {
    const place = document.createComment('oc-contest-hero');
    holder.before(place);
    putHero(place, next, rating);
    undo.push(() => {
      holder.parentElement?.querySelector(':scope > .oc-contest-hero')?.remove();
    });
    for (const row of rows) if (next.group.some((shown) => shown === factsOfRow.get(row))) rowsInHero.add(row);
  }
  syncRows();
}

/** The button that shows the upcoming contests after the first ones, until the page is left. */
function foldLaterContests(table: HTMLElement, undo: Undo[]): void {
  const holder = table.parentElement;
  if (!holder?.parentElement) return;
  const more = el('button', {
    type: 'button',
    class: 'oc-button oc-contest-show-more',
    'data-oc-works-alone': 'more-upcoming-contests',
    onclick: () => {
      const first = table.querySelector<HTMLElement>('tr[data-oc-contest-later]');
      showsAll = true;
      syncRows();
      if (contestsLayout() === 'board') mosaics.get(table)?.focus(first?.dataset.contestid);
      else first?.querySelector<HTMLElement>('a')?.focus();
    },
  });
  add(holder.parentElement, more, holder.nextSibling, undo);
  undo.push(() => {
    showsAll = false;
  });
  followFilter(table, undo);
  syncRows();
}

/** Board draws the contests as cards over the list, whose rows then stay out of sight. */
function drawMosaic(table: HTMLElement, undo: Undo[]): void {
  const mosaic = contestMosaic(table.parentElement ?? table, announceDrawn);
  mosaics.set(table, mosaic);
  undo.push(() => {
    mosaics.delete(table);
    mosaic.remove();
  });
  followFilter(table, undo);
  syncRows();
}

function rememberContests(facts: readonly ContestFacts[]): void {
  rememberRegistrations(new Map(facts.map(({ id, registered }) => [id, registered])));
  rememberContestPlans(
    new Map(
      facts
        .filter(({ phase }) => NOT_STARTED.has(phase))
        .map(({ id, name, length, opensAt, startsAt, phase }) => [
          id,
          { length, opensAt: opensAt ?? 0, name: name.raw, startsAt: startsAt ?? 0, isOpen: phase === 'open' },
        ]),
    ),
  );
}

/** What every layout says about the next contest once the last upcoming row is read: the line over the list, and no side box that repeats it. */
function introduceNextContest(lastRow: HTMLElement, undo: Undo[]): void {
  const table = lastRow.closest('table');
  const list = lastRow.closest('.datatable') ?? table?.parentElement;
  if (!table || !list) return;
  const isOnlyList = isOnlyContestList(table);
  if (!isOnlyList) foldLaterContests(table, undo);
  const facts = [...table.querySelectorAll('tr[data-contestid]')].flatMap((row) => factsOfRow.get(row) ?? []);
  if (contestsHeld(table) === 'upcoming') drawMosaic(table, undo);
  rememberContests(facts);
  markRepeatedBox(new Set(facts.map(({ id }) => id)), undo);
  // There the list is the running round, so a line over it would name the same contest twice.
  if (isOnlyList) readContestList();
  else undo.push(followNextLine(list, facts));
}

/** Marks the "Pay attention" box when the list has every contest in it; the page then leaves the box out. */
function markRepeatedBox(listed: ReadonlySet<number>, undo: Undo[]): void {
  const box = document.querySelector('#sidebar .contest-state-phase')?.closest('#sidebar > *');
  if (!box) return;
  const named = [...box.querySelectorAll('a[href]')].flatMap((link) => {
    const ids = /^\/(?:contest|contests|contestRegistration)\/([\d,]+)/.exec(link.getAttribute('href') ?? '')?.[1];
    return ids ? ids.split(',').map(Number) : [];
  });
  if (named.length && named.every((id) => listed.has(id))) setAttribute(box, 'data-oc-contest-repeats-list', '', undo);
}

function draw(parts: ContestRowParts, undo: Undo[]): void {
  const { row, past, nameLink, title, writers, state, action } = parts;
  const stateWords = stateWordsOfRow.get(row) ?? wordsOf(state);
  const facts = factsOfRow.get(row) ?? readFacts(parts, stateWords);
  drawTableOnce(parts, undo);
  const nameCell = title.parentElement;
  if (nameCell) add(nameCell, contestEmblem(facts.name), title, undo);
  if (facts.name.title !== facts.name.raw) {
    if (nameLink.localName === 'a') setAttribute(nameLink, 'aria-label', facts.name.raw, undo);
    reword([...nameLink.childNodes], titleWords(facts), undo);
  }
  const chips = contestChips(facts);
  if (chips) add(title, chips, nameLink.nextSibling, undo);
  const line = writersLine(facts.writers.map((link) => link.textContent.trim()));
  if (line) {
    add(title, line, null, undo);
    // Moved as one node, so the handle links keep their neighbours and Table draws them as before.
    line.insertBefore(writers, line.querySelector('.oc-contest-more'));
    fitWriters(line);
    undo.push(() => {
      line.before(writers);
    });
  }
  add(title, metaLine(facts, past), null, undo);
  drawState(parts, facts, stateWords, undo);
  const virtual = action.querySelector('[data-oc-contest-act="virtual"]');
  if (virtual)
    setAttribute(virtual, 'title', 'Take this past contest now with its timer. Your rating does not change.', undo);
  if (isLastOfList(parts)) drawHero(row, undo);
  announceDrawn();
}

/** The last row of the upcoming list, or of the only list of a page that has a contest that has not ended. */
function isLastOfList({ row }: ContestRowParts): boolean {
  const table = row.closest('table');
  if (!table || row.nextElementSibling) return false;
  return !table.closest('.contests-table') || (isOnlyContestList(table) && contestsHeld(table) !== 'past');
}

const isInPastList = ({ row }: ContestRowParts): boolean => {
  const table = row.closest('table');
  return table !== null && contestsHeld(table) === 'past';
};

/** The Grid draws the past contests itself, so their rows wait for another layout as they do in Table. */
const isDrawnNow = (parts: ContestRowParts): boolean =>
  drawsContestCards() && !(contestsLayout() === 'grid' && isInPastList(parts));

function followLayout(): void {
  for (const entry of waiting.splice(0)) {
    if (!entry.parts.row.isConnected) continue;
    if (isDrawnNow(entry.parts)) drawWhenNear(entry.parts, entry.undo);
    else waiting.push(entry);
  }
  syncRows();
}

/** Past rows drawn at once; the ones further down wait until they come near, because most visits never reach them. */
const PAST_ROWS_AT_ONCE = 8;
const NEAR = '1200px 0px';
const far = new Map<Element, () => void>();
let nearness: IntersectionObserver | undefined;

function drawWhenNear(parts: ContestRowParts, undo: Undo[]): void {
  const { row } = parts;
  writeRoles(row, undo);
  if (!parts.past || !row.parentElement || row.matches(`:nth-child(-n + ${String(PAST_ROWS_AT_ONCE + 1)})`)) {
    draw(parts, undo);
    return;
  }
  nearness ??= new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) if (isIntersecting) far.get(target)?.();
    },
    { rootMargin: NEAR },
  );
  far.set(row, () => {
    forget();
    draw(parts, undo);
  });
  const forget = (): void => {
    nearness?.unobserve(row);
    far.delete(row);
  };
  nearness.observe(row);
  undo.push(forget);
}

/** The contests after those of the page, as an earlier contest list named them. */
function laterContests(listed: ReadonlySet<number>, now: number): ContestFacts[] {
  const registered = registeredContests();
  return Object.entries(contestPlans())
    .map(([key, plan]) => ({ id: Number(key), ...plan }))
    .filter(({ id, name, startsAt }) => name && startsAt > now && !listed.has(id))
    .sort((a, b) => a.startsAt - b.startsAt)
    .slice(0, FIRST_UPCOMING)
    .map(({ id, name, length, startsAt, opensAt, isOpen }) => {
      const hasOpened = isOpen || (opensAt > 0 && opensAt <= now);
      const phase = registered.has(id) ? 'registered' : opensAt > now ? 'waiting' : hasOpened ? 'open' : 'other';
      const { day, year, far, clock } = dayAndClock(new Date(startsAt), new Date(now));
      return {
        id,
        name: parseContestName(name),
        phase,
        registered: phase === 'registered',
        day: far ? `${day}, ${year}` : day,
        clock,
        length,
        people: '',
        peopleHref: null,
        writers: [],
        registerHref: phase === 'open' ? `/contestRegistration/${String(id)}` : null,
        ownAction: [],
        startsAt,
        endsAt: null,
        opensAt,
        closesAt: null,
        stateWords: '',
        stateEndsAt: null,
        standings: null,
        virtualHref: null,
        extraRegistration: null,
      };
    });
}

/** Puts what `draw` makes over `list` and draws it again when a time in it reaches zero, while it is on the page. */
function putOver(list: Element, draw: (redraw: () => void) => HTMLElement | null, undo: Undo[]): void {
  const node = draw(() => {
    if (!node?.isConnected) return;
    putOver(node, draw, undo);
    node.remove();
    startCountdowns();
  });
  if (!node) return;
  list.before(node);
  undo.push(() => {
    node.remove();
  });
}

/**
 * A page with one to three contests, which Codeforces serves during a round and just after it: large cards in Lineup and
 * Board, with the next contests under them, and the rows of Codeforces in Table (D251). Every layout is in the page, so
 * a switch only changes an attribute.
 */
function drawShortList(parts: ContestRowParts, table: HTMLTableElement, undo: Undo[]): void {
  const { row } = parts;
  const facts = readFacts(parts, wordsOf(parts.state));
  factsOfRow.set(row, facts);
  writeTimeLeft(parts, facts, undo);
  if (!parts.past) writeAction(parts, facts, undo);
  rewordEverywhere(textNodes(parts.length), shortLength(parts.length.textContent), undo);
  if (row.nextElementSibling) return;
  const list = table.closest('.datatable') ?? table;
  const contests = [...table.querySelectorAll('tr[data-contestid]')].flatMap((each) => factsOfRow.get(each) ?? []);
  const listed = new Set(contests.map(({ id }) => id));
  setAttribute(list, 'data-oc-contest-short', '', undo);
  if (contests.every(({ phase, stateWords }) => phase === 'finished' && !stateWords))
    setAttribute(table, 'data-oc-contest-no-state', '', undo);
  const rating = knownOwnRating();
  putOver(list, (redraw) => largeCards(contests, rating, redraw), undo);
  putOver(list, (redraw) => nextRows(laterContests(listed, Date.now()), redraw), undo);
  rememberContests(contests);
  markRepeatedBox(listed, undo);
  readContestList();
  startCountdowns();
  if (drawsContestCards()) announceDrawn();
  else onContestsLayoutChanged(announceDrawn);
}

/**
 * Adds the parts that Lineup and Board show to a contest row; the stylesheet picks what each layout shows, so a switch
 * between them only changes an attribute. A page that opens as Table keeps Codeforces' rows until the user picks another
 * layout, with the times and the words about registration that every layout has.
 */
export function drawContestCard(parts: ContestRowParts, undo: Undo[]): void {
  if (contestsLayout() === null) return;
  const table = parts.row.closest('table');
  if (!followingLayout) {
    followingLayout = true;
    onContestsLayoutChanged(followLayout);
  }
  if (table && isShortContestList(table)) {
    drawShortList(parts, table, undo);
    return;
  }
  if (parts.past && isInPastList(parts)) addPastRow(parts, undo);
  if (!parts.past) {
    const stateWords = wordsOf(parts.state);
    const facts = readFacts(parts, stateWords);
    stateWordsOfRow.set(parts.row, stateWords);
    factsOfRow.set(parts.row, facts);
    writeTimeLeft(parts, facts, undo);
    writeAction(parts, facts, undo);
  }
  rewordEverywhere(textNodes(parts.length), shortLength(parts.length.textContent), undo);
  if (isDrawnNow(parts)) drawWhenNear(parts, undo);
  else {
    const entry = { parts, undo };
    waiting.push(entry);
    undo.push(() => {
      const at = waiting.indexOf(entry);
      if (at >= 0) waiting.splice(at, 1);
    });
  }
  if (isLastOfList(parts)) introduceNextContest(parts.row, undo);
  if (!parts.past && !parts.row.nextElementSibling) startCountdowns();
}
