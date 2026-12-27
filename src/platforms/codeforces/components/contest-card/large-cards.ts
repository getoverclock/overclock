import { el } from '@/core/dom/create-element';
import { isRatedFor } from '@/platforms/codeforces/contest-name';

import type { ContestFacts } from './contest-facts';
import { countdown } from './countdown';
import { contestEmblem } from './emblem';
import { contestChips, mainAction, registrationDeadline, titleWords } from './hero';
import { writerChips } from './writers';

const contestHref = (id: number, page = ''): string => `/contest/${String(id)}${page}`;
const isPast = (at: number | null, now: number): boolean => at !== null && at <= now;

/** Codeforces writes "open hacking:" before its countdown; as a title it reads "Open hacking". */
const asTitle = (words: string): string => {
  const text = words.replace(/[\s:,(]+$/, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export type Stage = 'ahead' | 'running' | 'over';

/** The page says where the contest stood when it was sent; the times move it on while the page stays open. */
export function stageOf({ phase, startsAt, endsAt }: ContestFacts, now: number): Stage {
  if (phase === 'testing' || phase === 'after' || phase === 'finished' || isPast(endsAt, now)) return 'over';
  return phase === 'running' || isPast(startsAt, now) ? 'running' : 'ahead';
}

export interface CardWords {
  /** The small line over the title; `null` when the large words say it already. */
  readonly state: string | null;
  readonly big: HTMLElement | string | null;
  readonly unit?: string;
  /** How much is done, from 0 to 100. */
  readonly share?: () => number;
  readonly say: (string | HTMLElement)[];
}

const clock = (until: number, redraw: () => void): HTMLElement => countdown(until, redraw, { role: 'timer' });

function overWords(facts: ContestFacts, now: number, redraw: () => void): CardWords {
  const { phase, stateWords, stateEndsAt, standings } = facts;
  if (phase === 'testing') {
    const percent = /(\d+)\s*%/.exec(stateWords)?.[1];
    const words = asTitle(stateWords.replace(/[\s:,(]*\d+\s*%\)?/, '')) || 'System testing';
    return {
      state: null,
      big: words,
      say: percent ? [`${percent}% judged`] : [],
      ...(percent ? { share: () => Number(percent) } : {}),
    };
  }
  // The round ended while the page was open: what the page says is older than that.
  if (phase !== 'after' && phase !== 'finished') return { state: null, big: 'Finished', say: [] };
  if (stateWords && stateEndsAt !== null && stateEndsAt > now)
    return { state: asTitle(stateWords), big: clock(stateEndsAt, redraw), unit: 'left', say: [] };
  // The words before a countdown are no longer true once it is over.
  if (stateWords && stateEndsAt === null) return { state: null, big: asTitle(stateWords), say: [] };
  return { state: null, big: standings?.words ?? 'Finished', say: [] };
}

export function wordsOf(facts: ContestFacts, stage: Stage, now: number, redraw: () => void): CardWords {
  const { startsAt, endsAt, registered, registerHref, name } = facts;
  if (stage === 'over') return overWords(facts, now, redraw);
  // Before the start the words stand under the time until the start, so they name what closes.
  const deadline = registrationDeadline(facts, stage === 'ahead' ? 'Registration closes in ' : undefined);
  if (stage === 'running')
    return {
      state: 'Running now',
      big: endsAt === null ? null : clock(endsAt, redraw),
      unit: 'left',
      ...(startsAt !== null && endsAt !== null
        ? { share: () => (100 * (Date.now() - startsAt)) / (endsAt - startsAt) }
        : {}),
      say: registered
        ? ['You are registered']
        : registerHref
          ? [
              el('a', { href: registerHref, 'aria-label': `Register for ${name.raw}` }, 'Register'),
              ...(deadline ? [deadline] : []),
            ]
          : [],
    };
  return {
    state: startsAt === null && facts.stateWords ? null : 'Before the start',
    big: startsAt === null ? asTitle(facts.stateWords) || null : clock(startsAt, redraw),
    unit: 'until start',
    say: facts.phase === 'waiting' || !deadline ? [] : [deadline],
  };
}

const link = (words: string, href: string, name: string, isPrimary = false): HTMLElement =>
  el(
    'a',
    { class: `oc-button${isPrimary ? ' oc-button--primary' : ''}`, href, 'aria-label': `${words}, ${name}` },
    words,
  );

/** The first button is the main one in every state: Register, then Enter, then the results. */
export function actions(facts: ContestFacts, stage: Stage, big: CardWords['big'], now: number): (HTMLElement | null)[] {
  const { id, name, standings, virtualHref } = facts;
  if (stage === 'ahead') return [mainAction(facts, true, now)];
  const table = standings?.href ?? contestHref(id, '/standings');
  if (stage === 'running') return [link('Enter', contestHref(id), name.raw, true), link('Standings', table, name.raw)];
  const words = standings && big !== 'Finished' && standings.words !== big ? standings.words : 'Standings';
  return [
    link(words, table, name.raw, true),
    link('Problems', contestHref(id), name.raw),
    virtualHref ? link('Virtual', virtualHref, name.raw) : null,
  ];
}

const fact = (label: string, value: (string | HTMLElement)[]): HTMLElement =>
  el('div', null, [el('dt', null, label), el('dd', null, value)]);

function progress(share: () => number): HTMLElement {
  const bar = el('i');
  const node = el('div', { class: 'oc-contest-large__bar', 'aria-hidden': 'true' }, bar);
  bar.style.width = `${String(Math.min(100, Math.max(0, share())))}%`;
  return node;
}

function largeCard(facts: ContestFacts, rating: number | null, redraw: () => void, now: number): HTMLElement {
  const stage = stageOf(facts, now);
  const { state, big, unit, share, say } = wordsOf(facts, stage, now, redraw);
  const isRated = rating !== null && stage !== 'over' && isRatedFor(facts.name.raw, rating);
  const buttons = actions(facts, stage, big, now).filter((action) => action !== null);
  const chips = contestChips(facts);
  return el(
    'article',
    { class: 'oc-contest-large', 'data-stage': stage, 'data-contest': facts.id, 'aria-label': facts.name.raw },
    [
      contestEmblem(facts.name),
      el('div', { class: 'oc-contest-large__name' }, [
        state ? el('span', { class: 'oc-contest-large__state' }, state) : null,
        el('h2', { class: 'oc-contest-large__title', title: facts.name.raw }, titleWords(facts)),
        chips,
        isRated ? el('span', { class: 'oc-contest-rated' }, 'Rated for you') : null,
      ]),
      el('div', { class: 'oc-contest-large__time' }, [
        big
          ? el('div', { class: 'oc-contest-large__big', 'data-words': typeof big === 'string' ? '' : null }, [
              big,
              unit && typeof big !== 'string' ? el('small', null, unit) : null,
            ])
          : null,
        share ? progress(share) : null,
        say.length ? el('div', { class: 'oc-contest-large__say' }, say) : null,
      ]),
      facts.writers.length ? writerChips(facts.writers) : null,
      el('dl', { class: 'oc-contest-large__facts' }, [
        facts.day ? fact('Start', [el('span', null, facts.day), el('small', null, facts.clock)]) : null,
        facts.length ? fact('Length', [facts.length]) : null,
        facts.people ? fact('Registered', [el('a', { href: facts.peopleHref }, facts.people)]) : null,
      ]),
      buttons.length ? el('div', { class: 'oc-contest-large__actions' }, buttons) : null,
    ],
  );
}

/** Of three contests the first card is the large one: the person's own, else one that is rated for the person. */
function ownFirst(contests: readonly ContestFacts[], rating: number | null): readonly ContestFacts[] {
  const own =
    contests.find(({ registered }) => registered) ??
    contests.find(({ name }) => rating !== null && isRatedFor(name.raw, rating));
  return own && contests.length > 2 ? [own, ...contests.filter((contest) => contest !== own)] : contests;
}

/**
 * The one to three contests of a short page as large cards over the full width (D251). `redraw` runs when a time in them
 * reaches zero: the caller draws the same contests again, which then read as started or finished.
 */
export function largeCards(
  contests: readonly ContestFacts[],
  rating: number | null,
  redraw: () => void = () => undefined,
  now = Date.now(),
): HTMLElement {
  return el(
    'section',
    { class: 'oc oc-contest-few', 'data-count': contests.length, 'aria-label': 'Contests' },
    ownFirst(contests, rating).map((facts) => largeCard(facts, rating, redraw, now)),
  );
}

/** The contests after those of the page, as the rows of Lineup, from what an earlier contest list said. */
export function nextRows(contests: readonly ContestFacts[], redraw: () => void, now = Date.now()): HTMLElement | null {
  if (!contests.length) return null;
  return el('section', { class: 'oc oc-contest-after', 'aria-labelledby': 'oc-contest-after' }, [
    el('h2', { id: 'oc-contest-after', class: 'oc-contest-after__title' }, 'Next contests'),
    el(
      'ul',
      { class: 'oc-contest-after__list' },
      contests.map((facts) =>
        el('li', { class: 'oc-contest-after__row', 'data-contest': facts.id }, [
          contestEmblem(facts.name),
          el('div', { class: 'oc-contest-after__name' }, [
            el('a', { href: `/contests/${String(facts.id)}`, title: facts.name.raw }, titleWords(facts)),
            contestChips(facts),
          ]),
          el('div', { class: 'oc-contest-after__start' }, [facts.day, el('small', null, facts.clock)]),
          el('div', { class: 'oc-contest-after__length' }, facts.length),
          el('div', { class: 'oc-contest-after__left' }, [
            el('small', null, 'in '),
            facts.startsAt === null ? '' : countdown(facts.startsAt, redraw),
          ]),
          el('div', { class: 'oc-contest-after__action' }, mainAction(facts, false, now)),
        ]),
      ),
    ),
  ]);
}
