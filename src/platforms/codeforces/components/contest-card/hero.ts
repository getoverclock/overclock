import { el, svg } from '@/core/dom/create-element';
import { chipsOf, divisionWords, isRatedFor, roundNumberLine } from '@/platforms/codeforces/contest-name';
import { chooseNextContest, type NextReason } from '@/platforms/codeforces/my-contests';

import type { ContestFacts } from './contest-facts';
import { countdown } from './countdown';
import { contestEmblem, contestPoster, emblemLabel } from './emblem';
import { writerChips } from './writers';

const ICONS = {
  calendar: [
    'M4.5 3.5h7a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z',
    'M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5',
  ],
  clock: ['M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z', 'M8 5v3.2l2 1.3'],
  people: ['M8 3a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', 'M3 13.5c.6-2.4 2.5-3.7 5-3.7s4.4 1.3 5 3.7'],
  check: ['M3.5 8.5l3 3 6-7'],
} as const;

export function contestIcon(name: keyof typeof ICONS): SVGElement {
  return svg(
    'svg',
    { class: 'oc-contest-icon', viewBox: '0 0 16 16', 'data-icon': name, 'aria-hidden': 'true' },
    ICONS[name].map((d) => svg('path', { d })),
  );
}

/** The title of a contest and its division as quiet words of the same size. */
export function titleWords({ name }: Pick<ContestFacts, 'name'>): (string | HTMLElement)[] {
  const division = divisionWords(name);
  return division ? [`${name.title} `, el('span', { class: 'oc-contest-division' }, division)] : [name.title];
}

/** The chips of a contest, after the Codeforces round number of a sponsored round; `null` when it has neither. */
export function contestChips({ name }: Pick<ContestFacts, 'name'>): HTMLElement | null {
  const round = roundNumberLine(name);
  const chips = chipsOf(name);
  if (!round && !chips.length) return null;
  return el('div', { class: 'oc-contest-chips oc-contest-part' }, [
    round ? el('span', { class: 'oc-contest-round' }, round) : null,
    chips.map(({ id, text }) => el('span', { class: 'oc-contest-chip', 'data-chip': id, title: text }, text)),
  ]);
}

/** The words and the time left of a registration deadline; at zero the words of `after` take their place. */
function deadlineWords(before: string, until: number, after: () => string | HTMLElement): HTMLElement {
  const words = el('span', { class: 'oc-contest-deadline' }, [
    before,
    countdown(until, () => {
      words.replaceChildren(after());
    }),
  ]);
  return words;
}

/** "Closes in 2d 21h", or "Registration opens in 21h 13m" for a contest that takes none yet; `null` without a time. */
export function registrationDeadline(
  { id, phase, opensAt, closesAt }: ContestFacts,
  closes = 'Closes in ',
): HTMLElement | null {
  const now = Date.now();
  if (phase === 'waiting' && opensAt !== null && opensAt > now)
    return deadlineWords('Registration opens in ', opensAt, () =>
      el('a', { href: `/contestRegistration/${String(id)}` }, 'Registration is open'),
    );
  if (closesAt !== null && closesAt > now) return deadlineWords(closes, closesAt, () => 'Registration closed');
  return null;
}

/** When registration opens, in place of a button that nobody can press. */
const waitingWords = (facts: ContestFacts): HTMLElement =>
  registrationDeadline(facts) ?? el('span', { class: 'oc-contest-deadline' }, 'Registration is not open yet');

const contestHref = ({ id }: ContestFacts, page = ''): string => `/contest/${String(id)}${page}`;
const hasStarted = ({ startsAt }: ContestFacts, now: number): boolean => startsAt !== null && startsAt <= now;
const isOver = ({ endsAt }: ContestFacts, now: number): boolean => endsAt !== null && endsAt <= now;

/** The one action of a contest, or its state in words when there is nothing to do. */
export function mainAction(facts: ContestFacts, large: boolean, now: number): HTMLElement | null {
  const size = large ? '' : ' oc-button--sm';
  if (hasStarted(facts, now)) {
    const over = isOver(facts, now);
    return el(
      'a',
      {
        class: `oc-button${size}${!over && (facts.registered || !facts.registerHref) ? ' oc-button--primary' : ''}`,
        href: contestHref(facts, over ? '/standings' : ''),
        'aria-label': `${over ? 'Standings of' : 'Enter'} ${facts.name.raw}`,
      },
      over ? 'Standings' : 'Enter',
    );
  }
  switch (facts.phase) {
    case 'open':
      return el(
        'a',
        {
          class: `oc-button${large ? ' oc-button--primary' : size}`,
          href: facts.registerHref,
          'aria-label': `Register for ${facts.name.raw}`,
        },
        'Register',
      );
    case 'registered':
      return el('span', { class: 'oc-contest-registered' }, [contestIcon('check'), 'Registered']);
    case 'waiting':
      return waitingWords(facts);
    default:
      return facts.ownAction.length
        ? el(
            'span',
            { class: 'oc-contest-own' },
            [...facts.ownAction].map((node) => node.cloneNode(true)),
          )
        : null;
  }
}

function actionWithDeadline(facts: ContestFacts, large: boolean, now: number): HTMLElement {
  // The row of a contest in the hero leaves the list, and its link to the standings with it.
  const running = large && hasStarted(facts, now) && !isOver(facts, now);
  const action = mainAction(facts, large, now);
  return el('div', { class: 'oc-contest-hero__action' }, [
    running
      ? el('div', { class: 'oc-contest-hero__buttons' }, [
          el('a', { class: 'oc-button oc-button--ghost', href: contestHref(facts, '/standings') }, 'Standings'),
          action,
        ])
      : action,
    running && facts.registerHref
      ? el('div', { class: 'oc-contest-hero__register' }, [
          el('a', { href: facts.registerHref, 'aria-label': `Register for ${facts.name.raw}` }, 'Register'),
          registrationDeadline(facts),
        ])
      : null,
    hasStarted(facts, now) || facts.phase === 'waiting' ? null : registrationDeadline(facts),
  ]);
}

function peopleCount(facts: ContestFacts, words: string): HTMLElement {
  return el('a', { class: 'oc-contest-count', href: facts.peopleHref }, [contestIcon('people'), words]);
}

function ticket(facts: ContestFacts, rating: number | null, now: number): HTMLElement {
  return el('div', { class: 'oc-contest-ticket', 'data-mine': facts.registered ? true : null }, [
    contestEmblem(facts.name),
    el('div', { class: 'oc-contest-ticket__text' }, [
      el('b', null, emblemLabel(facts.name)),
      facts.people ? peopleCount(facts, facts.people) : null,
      isMine(facts, rating) ? el('span', { class: 'oc-contest-rated' }, 'Rated for you') : null,
    ]),
    actionWithDeadline(facts, false, now),
  ]);
}

const isMine = ({ name }: ContestFacts, rating: number | null): boolean =>
  rating !== null && isRatedFor(name.raw, rating);

export interface NextContests {
  readonly group: readonly ContestFacts[];
  readonly reason: NextReason;
}

/**
 * The contests the hero shows: the next contest for the user ({@link chooseNextContest}), with the ones that share its
 * start and its title, such as the three divisions of one round. A running contest stands alone: the user is in it.
 */
export function nextContests(
  upcoming: readonly ContestFacts[],
  rating: number | null,
  now = Date.now(),
): NextContests | null {
  const next = chooseNextContest(upcoming, (facts) => ({ ...facts, name: facts.name.raw }), rating, now);
  if (!next?.contest.day) return null;
  const { contest: first, reason } = next;
  if (reason === 'running') return { group: [first], reason };
  // In page order: the countdowns are read one after another, so equal starts can differ by a second.
  const group = upcoming.filter(
    (facts) =>
      facts.startsAt !== null &&
      facts.day === first.day &&
      facts.clock === first.clock &&
      facts.name.title === first.name.title,
  );
  return { group, reason };
}

const metaItem = (icon: keyof typeof ICONS, text: string): HTMLElement =>
  el('span', { class: 'oc-contest-meta-item' }, [contestIcon(icon), text]);

/** The large time: until the start, then "Started" over the time left, then "Finished". */
function heroTime(shown: ContestFacts, running: boolean, now: number, redraw: () => void): HTMLElement | null {
  const { startsAt, endsAt } = shown;
  if (startsAt === null) return null;
  const big = { class: 'oc-contest-hero__count', role: 'timer' };
  const quiet = (words: string | (string | HTMLElement)[]): HTMLElement =>
    el('span', { class: 'oc-contest-quiet' }, words);
  let parts: (HTMLElement | null)[];
  if (isOver(shown, now)) parts = [el('a', { ...big, role: null, href: contestHref(shown, '/standings') }, 'Finished')];
  else if (startsAt > now) parts = [countdown(startsAt, redraw, big), quiet('until start')];
  else if (running && endsAt !== null) parts = [countdown(endsAt, redraw, big), quiet('left')];
  else
    parts = [
      el('a', { ...big, role: null, href: contestHref(shown) }, 'Started'),
      endsAt === null ? null : quiet([countdown(endsAt, redraw), ' left']),
    ];
  return el('div', { class: 'oc-contest-hero__time' }, parts);
}

const LABELS: Readonly<Record<NextReason, string>> = {
  running: 'Running now',
  registered: 'Your next contest',
  rated: 'Your next contest',
  time: 'Next contest',
};

/**
 * The card of the next contest, or of every division of the next round. `redraw` runs when a time in it reaches zero:
 * the caller draws the same contests again, which then read as started or finished.
 */
export function contestHero(
  { group, reason }: NextContests,
  rating: number | null,
  redraw: () => void = () => undefined,
  now = Date.now(),
): HTMLElement | null {
  const [first] = group;
  if (!first || first.startsAt === null) return null;
  const single = group.length === 1;
  const label = isOver(first, now) ? 'Finished' : hasStarted(first, now) ? 'Running now' : LABELS[reason];
  const extra = group.find(({ extraRegistration }) => extraRegistration)?.extraRegistration;
  return el('section', { class: 'oc oc-contest-hero', 'data-group': !single, 'aria-label': label }, [
    // Without a poster the divisions on the tickets are the first marks; the plate takes its place in a narrow column.
    single ? [contestPoster(first.name.emblem, first.name.flags.unrated), contestEmblem(first.name)] : null,
    el('div', { class: 'oc-contest-hero__main' }, [
      el('span', { class: 'oc-contest-hero__eyebrow' }, label),
      el('h2', { class: 'oc-contest-hero__title', title: single ? first.name.raw : null }, [
        single ? titleWords(first) : first.name.title,
      ]),
      single ? contestChips(first) : null,
      el('div', { class: 'oc-contest-hero__meta' }, [
        metaItem('calendar', `${first.day} · ${first.clock}`),
        metaItem('clock', first.length),
        single && first.people ? peopleCount(first, `${first.people} registered`) : null,
        single && isMine(first, rating) ? el('span', { class: 'oc-contest-rated' }, 'Rated for you') : null,
      ]),
      first.writers.length ? writerChips(first.writers) : null,
    ]),
    el('div', { class: 'oc-contest-hero__side' }, [
      heroTime(group.find(({ registered }) => registered) ?? first, reason === 'running', now, redraw),
      single ? actionWithDeadline(first, true, now) : null,
      extra && !hasStarted(first, now)
        ? el('span', { class: 'oc-contest-quiet oc-contest-extra' }, [
            'Extra registration',
            // The site's own help mark: its script opens the text on a click, as it does in the row.
            el('i', { class: 'icon-question-sign clickable-title', title: extra }),
          ])
        : null,
    ]),
    single
      ? null
      : el(
          'div',
          { class: 'oc-contest-hero__tickets' },
          group.map((facts) => ticket(facts, rating, now)),
        ),
  ]);
}
