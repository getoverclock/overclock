import { el } from '@/core/dom/create-element';
import { nextOne } from '@/platforms/codeforces/components/contest-grid/next-line';
import { applyFriendState } from '@/platforms/codeforces/components/user-handle/friend-marks';
import { isRatedFor } from '@/platforms/codeforces/contest-name';
import { knownOwnRating } from '@/platforms/codeforces/own-rating';

import { type ContestFacts, unratedAllowedNote } from './contest-facts';
import { startCountdowns } from './countdown';
import { contestEmblem } from './emblem';
import { contestChips, contestIcon, registrationDeadline, titleWords } from './hero';
import { actions, stageOf, wordsOf } from './large-cards';
import { fitWriters, writersLine } from './writers';

/**
 * The place of a card in Board (D252): the lead alone or with cards beside it, one tall card or two low ones, and the
 * rows under them with two or three cards.
 */
export type TileShape = 'alone' | 'lead' | 'tall' | 'side' | 'half' | 'third';

/**
 * The shapes of `count` cards, the lead first. Every row is full for every count: one card beside the lead when that
 * leaves whole rows, else two, then rows of two until rows of three hold the rest. So a nearer contest is never narrower
 * than a later one of the rows.
 */
export function tileShapes(count: number): TileShape[] {
  if (count <= 0) return [];
  if (count === 1) return ['alone'];
  const shapes: TileShape[] = count === 2 || count === 4 ? ['lead', 'tall'] : ['lead', 'side', 'side'];
  while (shapes.length < count) {
    const left = count - shapes.length;
    shapes.push(...(left % 3 === 0 ? (['third', 'third', 'third'] as const) : (['half', 'half'] as const)));
  }
  return shapes;
}

/** The person's next contest, as in the line over Grid and Table; else the round that runs, the own one first. */
function leadOf(contests: readonly ContestFacts[], rating: number | null, now: number): ContestFacts | undefined {
  const running = contests.filter((facts) => stageOf(facts, now) === 'running');
  return nextOne(contests, rating, now) ?? running.find(({ registered }) => registered) ?? running[0] ?? contests[0];
}

/** The lead, then the others by their start. One that has started and does not say when stands before all of them. */
export function inBoardOrder(contests: readonly ContestFacts[], lead: ContestFacts, now: number): ContestFacts[] {
  const start = (facts: ContestFacts): number =>
    facts.startsAt ?? (stageOf(facts, now) === 'ahead' ? Number.MAX_VALUE : 0);
  return [lead, ...contests.filter((facts) => facts !== lead).toSorted((a, b) => start(a) - start(b))];
}

function writers({ writers: links }: ContestFacts): HTMLElement | null {
  const line = writersLine(links.map((link) => link.textContent.trim()));
  const own = links.map((link) => link.cloneNode(true) as HTMLAnchorElement);
  line?.insertBefore(el('span', { class: 'oc-contest-handles' }, own), line.querySelector('.oc-contest-more'));
  // The scheduler does not see what an adapter adds, so the star of a friend is put here.
  own.forEach((name) => {
    applyFriendState(name);
  });
  if (line) fitWriters(line);
  return line;
}

function metaOf(facts: ContestFacts): HTMLElement {
  const { id, day, clock, length, people, peopleHref, extraRegistration } = facts;
  const unratedAllowed = unratedAllowedNote(id);
  return el('div', { class: 'oc-contest-tile__meta' }, [
    day ? el('span', null, day) : null,
    clock ? el('span', null, clock) : null,
    length ? el('span', null, length) : null,
    people
      ? el('span', null, [
          el('a', { class: 'oc-contest-count', href: peopleHref, 'aria-label': `${people} registered` }, [
            contestIcon('people'),
            people,
          ]),
        ])
      : null,
    unratedAllowed ? el('span', { class: 'oc-contest-tile__unrated' }, unratedAllowed) : null,
    // The site's own help mark: its script opens the text on a click, as it does in the row.
    extraRegistration ? el('i', { class: 'icon-question-sign clickable-title', title: extraRegistration }) : null,
  ]);
}

function tile(facts: ContestFacts, isLead: boolean, rating: number | null, redraw: () => void): HTMLElement {
  const now = Date.now();
  const stage = stageOf(facts, now);
  const { id, name } = facts;
  const { state, big, unit, say } = wordsOf(facts, stage, now, redraw);
  const isAhead = stage === 'ahead';
  const shown = actions(facts, stage, big, now).filter((action) => action !== null);
  // A small card has one way to the results, and its name leads to the problems.
  const isAct = (part: HTMLElement): boolean => part.matches('.oc-button, .oc-contest-registered');
  const act = isLead ? shown : shown.filter(isAct).slice(0, stage === 'over' ? 1 : 2);
  const opens = isLead ? undefined : shown.find((part) => part.matches('.oc-contest-deadline'));
  // On a small card the words stand beside the writers, so they are the short ones of the rows.
  const closes = isLead || !isAhead || !say.length ? null : registrationDeadline(facts);
  const said = [...(isLead ? [] : shown.filter((part) => !isAct(part))), ...(closes ? [closes] : say)];
  if (!isLead)
    for (const button of act) {
      if (!button.matches('.oc-button')) continue;
      button.classList.toggle('oc-button--primary', stage === 'running' && facts.registered && button === act[0]);
      button.classList.add('oc-button--sm');
    }
  const isClock = big !== null && typeof big !== 'string';
  const time =
    big &&
    el('div', { class: 'oc-contest-tile__time', 'data-words': isClock ? null : '' }, [
      isClock && isAhead && !isLead ? el('small', null, 'in') : null,
      big,
      isClock && unit && !(isAhead && !isLead) ? el('small', null, unit) : null,
    ]);
  const title = el(
    'h2',
    { class: 'oc-contest-tile__name', title: name.raw },
    el('a', { href: `/${isAhead ? 'contests' : 'contest'}/${String(id)}` }, titleWords(facts)),
  );
  const stateLine =
    state && !isAhead ? el('span', { class: 'oc-contest-tile__state', 'data-stage': stage }, state) : null;
  const isRated = isLead && rating !== null && stage !== 'over' && isRatedFor(name.raw, rating);
  const chips = contestChips(facts);
  const action = act.length ? el('div', { class: 'oc-contest-tile__actions' }, act) : null;
  const sayLine = said.length ? el('div', { class: 'oc-contest-tile__say' }, said) : null;
  // The plate is full here; the chip says that a contest is unrated.
  const plate = contestEmblem({ emblem: name.emblem, flags: { ...name.flags, unrated: false } });
  return el(
    'article',
    {
      class: 'oc-contest-tile',
      'data-contest': id,
      'data-emblem': name.emblem,
      'data-lead': isLead ? true : null,
      'data-neutral': plate.hasAttribute('data-neutral') ? true : null,
      'aria-label': name.raw,
    },
    [
      plate,
      el(
        'div',
        { class: 'oc-contest-tile__body' },
        isLead
          ? [
              el('div', { class: 'oc-contest-tile__head' }, [
                stateLine,
                title,
                metaOf(facts),
                isRated ? el('span', { class: 'oc-contest-tile__rated' }, 'Rated for you') : null,
                chips,
                writers(facts),
              ]),
              time,
              action || sayLine ? el('div', { class: 'oc-contest-tile__foot' }, [action, sayLine]) : null,
            ]
          : [
              el('div', { class: 'oc-contest-tile__top' }, [time, action ?? (opens ? writers(facts) : null)]),
              title,
              metaOf(facts),
              chips,
              el('div', { class: 'oc-contest-tile__foot' }, [stateLine, opens ? null : writers(facts), sayLine]),
            ],
      ),
    ],
  );
}

export interface ContestMosaic {
  /** Draws these contests, in any order, and fills the rectangle with them. */
  show(contests: readonly ContestFacts[]): void;
  /** Puts the focus on the name of a contest. */
  focus(id: string | undefined): void;
  remove(): void;
}

/**
 * The cards of Board, before `place`. The lead is chosen once, from what is known at the first draw, so nothing moves
 * when the rating arrives; a search that leaves the lead out chooses among what it found. Cards that stay are kept,
 * with their photos and the focus in them.
 */
export function contestMosaic(place: Element, onDrawn: () => void): ContestMosaic {
  const section = el('section', { class: 'oc oc-contest-mosaic', 'aria-label': 'Current or upcoming contests' });
  const tiles = new Map<ContestFacts, HTMLElement>();
  let chosen: ContestFacts | undefined;
  let rating: number | null = null;

  const draw = (facts: ContestFacts, isLead: boolean): HTMLElement => {
    const node = tile(facts, isLead, rating, () => {
      const old = tiles.get(facts);
      if (!old?.isConnected) return;
      const next = draw(facts, isLead);
      if (old.dataset.shape) next.dataset.shape = old.dataset.shape;
      old.replaceWith(next);
      onDrawn();
      startCountdowns();
    });
    tiles.set(facts, node);
    return node;
  };

  return {
    show(contests) {
      const now = Date.now();
      if (!chosen) {
        rating = knownOwnRating();
        chosen = leadOf(contests, rating, now);
      }
      const lead = chosen && contests.includes(chosen) ? chosen : leadOf(contests, rating, now);
      const order = lead ? inBoardOrder(contests, lead, now) : [];
      const shapes = tileShapes(order.length);
      for (const [facts, node] of tiles) {
        if (order.includes(facts) && node.hasAttribute('data-lead') === (facts === lead)) continue;
        node.remove();
        tiles.delete(facts);
      }
      const known = new Set(tiles.keys());
      order.forEach((facts, at) => {
        const node = tiles.get(facts) ?? draw(facts, facts === lead);
        node.dataset.shape = shapes[at];
        if (section.children[at] !== node) section.insertBefore(node, section.children[at] ?? null);
      });
      section.hidden = !order.length;
      if (!section.isConnected) place.before(section);
      if (order.every((facts) => known.has(facts))) return;
      onDrawn();
      startCountdowns();
    },
    focus(id) {
      section.querySelector<HTMLElement>(`[data-contest="${String(id)}"] .oc-contest-tile__name > a`)?.focus();
    },
    remove() {
      section.remove();
      tiles.clear();
    },
  };
}
