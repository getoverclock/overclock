import { el } from '@/core/dom/create-element';
import { formatComingTime } from '@/core/format/time';
import { peekContestInfo } from '@/platforms/codeforces/api/queries';
import { lengthWords, timeUntil } from '@/platforms/codeforces/components/contest-card/contest-facts';
import { countdown, startCountdowns } from '@/platforms/codeforces/components/contest-card/countdown';
import { contestEmblem, emblemLabel } from '@/platforms/codeforces/components/contest-card/emblem';
import { contestIcon } from '@/platforms/codeforces/components/contest-card/hero';
import { countdownSeconds } from '@/platforms/codeforces/contest-clock';
import {
  divisionWords,
  isRatedFor,
  parseContestName,
  type ParsedContestName,
} from '@/platforms/codeforces/contest-name';
import {
  chooseNextContest,
  contestPlans,
  type NextCandidate,
  registeredContests,
  rememberContestPlans,
} from '@/platforms/codeforces/my-contests';
import { knownOwnRating } from '@/platforms/codeforces/own-rating';

import type { SkinAdapter } from './adapter';

/** Attribute on a contest of the "Pay attention" box once its parts are in place: "running", "before" or "other". */
const CONTEST_ATTRIBUTE = 'data-oc-aside-contest';
/** Attribute on the next contest of the user, which stands first and has the countdown and the button. */
const LEAD_ATTRIBUTE = 'data-oc-aside-contest-lead';
/** Attribute on the block that holds the contests, which is drawn as one card. */
const CARD_ATTRIBUTE = 'data-oc-aside-contest-card';

/** Codeforces' words for a phase. A phase in another language is shown in its own words. */
const PHASES: Readonly<Record<string, 'running' | 'before'>> = {
  'Contest is running': 'running',
  'Before contest': 'before',
};
const EXTRA_REGISTRATION = /^\s*\*\s*has extra registration/i;
/** Codeforces closes registration this long before the start. */
const REGISTRATION_CLOSES_MS = 5 * 60_000;
const CONTESTS_PAGE = /^\/contests(?:\/|$)/;

type Undo = () => void;
const drawn = new WeakMap<Element, Undo[]>();

/** What the user can do about a contest; `unknown` when neither Codeforces nor an earlier page tells. */
type Registration = 'open' | 'registered' | 'opens-later' | 'closed' | 'unknown';

interface AsideContest {
  readonly id: number | null;
  readonly name: ParsedContestName;
  readonly phase: 'running' | 'before' | 'other';
  /** Codeforces' own words for the phase. */
  readonly phaseWords: string;
  /** The start of a contest ahead, the end of a running one, in milliseconds; `null` when the box does not tell. */
  readonly until: number | null;
  readonly timeWords: string;
  readonly registration: Registration;
  readonly opensAt: number;
  readonly length: string;
}

/** The id in the registration link, else in the link of the name; of two divisions in one link, the last. */
function idOf(link: HTMLAnchorElement, register: HTMLAnchorElement | undefined): number | null {
  const own = /^\/contestRegistration\/(\d+)/.exec(register?.getAttribute('href') ?? '')?.[1];
  const ids = own ?? /^\/contests?\/([\d,]+)/.exec(link.getAttribute('href') ?? '')?.[1];
  const id = Number(ids?.split(',').at(-1));
  return id > 0 ? id : null;
}

function registrationOf(
  id: number | null,
  register: HTMLAnchorElement | undefined,
  startsAt: number | null,
  opensAt: number,
  now: number,
): Registration {
  if (register) return 'open';
  if (id !== null && registeredContests().has(id)) return 'registered';
  if (opensAt > now) return 'opens-later';
  return startsAt !== null && startsAt - now <= REGISTRATION_CLOSES_MS ? 'closed' : 'unknown';
}

/**
 * The phase of a contest in another interface language. Registration is open before the start, and the site's own
 * countdown is named after the moment it runs to: `before-contest-2295-finish` while the contest runs.
 */
function phaseByLinks(
  link: HTMLAnchorElement,
  register: HTMLAnchorElement | undefined,
  time: HTMLElement | null,
): 'running' | 'before' | 'other' {
  if (!time) return 'other';
  if (/-finish\b/.test(time.className)) return 'running';
  if (/before-contest-\d+-start\b/.test(time.className)) return 'before';
  // Before the start the name leads to the list of contests, during the contest to its standings.
  if (/^\/contests\/[\d,]+/.test(link.getAttribute('href') ?? '')) return 'before';
  if (/^\/contest\/\d+/.test(link.getAttribute('href') ?? '')) return 'running';
  return register ? 'before' : 'other';
}

function readContest({ phase, link, register, time }: NativeParts, now: number): AsideContest {
  const phaseWords = phase.textContent.trim();
  const timeWords = time?.textContent.trim() ?? '';
  const seconds = countdownSeconds(timeWords, time?.querySelector('[title]')?.getAttribute('title') ?? null);
  const until = seconds === null ? null : now + seconds * 1000;
  const id = idOf(link, register);
  const plan = id === null ? undefined : contestPlans()[id];
  const opensAt = plan?.opensAt ?? 0;
  const kind = PHASES[phaseWords] ?? phaseByLinks(link, register, time);
  return {
    id,
    name: parseContestName(link.textContent),
    phase: kind,
    phaseWords,
    until,
    timeWords,
    registration: registrationOf(id, register, kind === 'before' ? until : null, opensAt, now),
    opensAt,
    length: plan?.length ?? '',
  };
}

/** Sets an attribute and remembers how it was, so Codeforces' node leaves as it came. */
function setAttribute(node: Element, name: string, value: string, undo: Undo[]): void {
  const before = node.getAttribute(name);
  node.setAttribute(name, value);
  undo.push(() => {
    if (before === null) node.removeAttribute(name);
    else node.setAttribute(name, before);
  });
}

/** The text of a node with some words in place of others; the arrow adapter may shorten the same text in between. */
function reword(text: ChildNode | null, from: RegExp | string, to: string, undo: Undo[]): void {
  if (!(text instanceof Text)) return;
  const native = typeof from === 'string' ? from : from.exec(text.data)?.[0];
  if (!native || !text.data.includes(native)) return;
  text.data = text.data.replace(native, to);
  undo.push(() => {
    text.data = text.data.replace(to, native);
  });
}

function drawName(link: HTMLAnchorElement, name: ParsedContestName, undo: Undo[]): void {
  if (name.title !== name.raw) {
    const words = [...link.childNodes];
    link.replaceChildren(name.title);
    setAttribute(link, 'aria-label', name.raw, undo);
    undo.push(() => {
      link.replaceChildren(...words);
    });
  }
  setAttribute(link, 'title', name.raw, undo);
}

/** The start to the minute: the countdown was written a moment before it is read. */
const minuteOf = (time: number): Date => new Date(Math.round(time / 60_000) * 60_000);

const comingTime = (time: number, now: number): string => formatComingTime(minuteOf(time), new Date(now));
/** "22:05" today, "Fri, 17:35" later. */
const endTime = (time: number, now: number): string => comingTime(time, now).replace(/^Today, /, '');

const contestHref = (id: number, page = ''): string => `/contest/${String(id)}${page}`;

function stateLink(contest: AsideContest, words: string, page = ''): HTMLElement | null {
  if (contest.id === null) return null;
  return el(
    'a',
    {
      class: 'oc-aside-contest__do',
      href: contestHref(contest.id, page),
      'aria-label': `${words} ${contest.name.raw}`,
    },
    words,
  );
}

const registeredWords = (): HTMLElement =>
  el('span', { class: 'oc-contest-registered' }, [contestIcon('check'), 'Registered']);

/** The one action of a contest, or its state in a word when there is nothing to do. */
function actionOf(contest: AsideContest, register: HTMLAnchorElement | undefined, isLead: boolean): Node | null {
  if (register) return register;
  if (contest.phase === 'running') return stateLink(contest, 'Enter');
  switch (contest.registration) {
    case 'registered':
      return registeredWords();
    case 'opens-later':
      // The caption of the lead says when registration opens.
      return isLead
        ? null
        : el('span', { class: 'oc-aside-contest__wait' }, `Opens in ${timeUntil(contest.opensAt - Date.now())}`);
    case 'closed':
      return el('span', { class: isLead ? 'oc-aside-contest__off' : 'oc-aside-contest__wait' }, 'Closed');
    default:
      return null;
  }
}

/** "Div. 2 · 2h · Rated for you". A name without a division tells its series. */
function factsLine(contest: AsideContest): HTMLElement {
  const { name, length } = contest;
  const kind =
    divisionWords(name) ?? (name.emblem === 'generic' ? '' : emblemLabel({ ...name, flags: ratedFlags(name) }));
  const rating = knownOwnRating();
  const rated = rating !== null && !name.flags.unrated && isRatedFor(name.raw, rating);
  const parts: (string | HTMLElement)[] = [kind, length].filter(Boolean);
  if (name.flags.unrated) parts.push('Unrated');
  else if (rated) parts.push(el('span', { class: 'oc-aside-contest__rated' }, 'Rated for you'));
  return el(
    'div',
    { class: 'oc-aside-contest__facts' },
    parts.flatMap((part, i) => (i ? [' · ', part] : [part])),
  );
}

const ratedFlags = (name: ParsedContestName): ParsedContestName['flags'] => ({ ...name.flags, unrated: false });

/**
 * Reads the length of a contest that no contest list showed yet, from the catalog this browser may hold. It asks
 * Codeforces nothing. A length that comes late stands last on its line, so nothing moves for it.
 */
async function findLength({ id }: AsideContest, facts: HTMLElement): Promise<void> {
  if (id === null) return;
  const seconds = (await peekContestInfo())?.value[id]?.[0];
  if (!seconds) return;
  const length = lengthWords(seconds / 60);
  rememberContestPlans(new Map([[id, { length }]]));
  if (facts.isConnected && !facts.querySelector('.oc-aside-contest__rated') && !facts.textContent.includes('Unrated'))
    facts.append(facts.textContent ? ` · ${length}` : length);
}

/** What stands under the countdown: when the contest starts or ends, or when registration opens. */
function captionOf(contest: AsideContest, now: number): HTMLElement {
  const { phase, until, registration, opensAt, phaseWords, timeWords } = contest;
  if (phase === 'before' && registration === 'opens-later')
    return el(
      'span',
      { title: until === null ? timeWords : comingTime(until, now) },
      `Registration opens in ${timeUntil(opensAt - now)}`,
    );
  if (until === null || phase === 'other')
    return el('span', null, until === null ? `${phaseWords} ${timeWords}`.trim() : phaseWords);
  if (phase === 'running')
    return el('span', { class: 'oc-aside-contest__live' }, `Running, ends ${endTime(until, now)}`);
  return el('span', null, comingTime(until, now));
}

/** The first contest: the time left in large figures over the start, and the button. */
function drawLead(contest: AsideContest, action: Node | null, note: Node | null, now: number): HTMLElement[] {
  const facts = factsLine(contest);
  if (!contest.length) void findLength(contest, facts);
  const { until, phase } = contest;
  const holder = el('div', { class: 'oc-aside-contest__action' }, action);
  const count =
    until === null
      ? null
      : countdown(
          until,
          () => {
            count?.replaceChildren(phase === 'running' ? 'Ended' : phase === 'before' ? 'Started' : timeUntil(0));
            if (phase === 'before') holder.replaceChildren(stateLink(contest, 'Enter') ?? '');
            else if (phase === 'running') holder.replaceChildren(stateLink(contest, 'Standings', '/standings') ?? '');
          },
          { class: 'oc-aside-contest__count' },
        );
  const when = el('div', { class: 'oc-aside-contest__when' }, [
    count,
    el('div', { class: 'oc-aside-contest__caption' }, [captionOf(contest, now), note]),
  ]);
  return [facts, el('div', { class: 'oc-aside-contest__act' }, [when, holder])];
}

/** A later contest: when it starts, how long that is from now, and its state in a word at the right end. */
function drawLater(contest: AsideContest, action: Node | null, note: Node | null, now: number): HTMLElement[] {
  const { until, phase, phaseWords, timeWords } = contest;
  const time =
    until === null
      ? [`${phaseWords} ${timeWords}`.trim()]
      : [
          phase === 'running'
            ? `Ends ${endTime(until, now)}`
            : phase === 'before'
              ? comingTime(until, now)
              : phaseWords,
          ' ',
          countdown(
            until,
            () => undefined,
            { class: 'oc-aside-contest__left' },
            {
              words: (left) => `· in ${timeUntil(left)}`,
            },
          ),
        ];
  return [
    el('div', { class: 'oc-aside-contest__line' }, [
      el('span', { class: 'oc-aside-contest__time' }, time),
      note,
      el('span', { class: 'oc-aside-contest__state' }, action),
    ]),
  ];
}

/** The words of extra registration with the site's help mark; a later contest has room for the mark alone. */
function noteOf(nodes: readonly ChildNode[], isLead: boolean, undo: Undo[]): HTMLElement | null {
  if (!nodes.length) return null;
  const note = el('span', { class: 'oc-aside-contest__note' });
  note.append(...nodes);
  const words = document.createTreeWalker(note, NodeFilter.SHOW_TEXT);
  const short = isLead ? 'Extra registration' : '';
  for (let text = words.nextNode(); text; text = words.nextNode())
    reword(text as Text, EXTRA_REGISTRATION, short, undo);
  return note;
}

/** The title of the box in the words of the page it leads to, and the link to that page. */
function drawTitle(box: Element, undo: Undo[]): void {
  const caption = box.querySelector(':scope > .caption');
  reword(caption?.firstChild ?? null, 'Pay attention', 'Contests', undo);
  const links = caption?.querySelector('.top-links');
  if (!links || CONTESTS_PAGE.test(location.pathname)) return;
  const all = el('a', { href: '/contests', 'aria-label': 'View all contests' }, 'View all');
  links.append(all);
  undo.push(() => {
    all.remove();
  });
}

interface NativeParts {
  readonly phase: HTMLElement;
  readonly link: HTMLAnchorElement;
  readonly register: HTMLAnchorElement | undefined;
  readonly time: HTMLElement | null;
}

function nativePartsOf(row: Element): NativeParts | null {
  const phase = row.querySelector<HTMLElement>(':scope > .contest-state-phase');
  const [link, register] = row.querySelectorAll<HTMLAnchorElement>(':scope > a');
  return phase && link ? { phase, link, register, time: row.querySelector<HTMLElement>(':scope > .countdown') } : null;
}

/** "5d 2h 15m" in milliseconds, 0 when the length is not known. */
const lengthMs = (length: string): number =>
  [...length.matchAll(/(\d+)([dhm])/g)].reduce(
    (sum, [, count, unit]) => sum + Number(count) * (unit === 'd' ? 1440 : unit === 'h' ? 60 : 1) * 60_000,
    0,
  );

/** The box tells only the end of a running contest. Without a known length it counts as started just now. */
function candidateOf({ id, name, phase, until, registration, length }: AsideContest, now: number): NextCandidate {
  const isRunning = phase === 'running';
  const startsAt = phase === 'other' || until === null ? null : isRunning ? until - lengthMs(length) : until;
  return {
    id: id ?? 0,
    name: name.raw,
    startsAt: startsAt !== null && isRunning ? Math.min(startsAt, now) : startsAt,
    endsAt: isRunning ? until : null,
    registered: registration === 'registered',
  };
}

interface CardOrder {
  readonly lead: Element;
  /** What the card held in Codeforces' order; `null` when no contest moved. */
  readonly native: readonly ChildNode[] | null;
}
const orders = new WeakMap<Element, CardOrder>();

/**
 * Puts the next contest of the user first and the others after it by start time, and returns the first. The choice is
 * made once, from what this browser knows when the card is drawn, so a fact that comes later never changes the first.
 */
function orderContests(card: Element, now: number): Element | undefined {
  const known = orders.get(card);
  if (known) return known.lead;
  const contests = [...card.children].flatMap((row) => {
    const parts = nativePartsOf(row);
    return parts ? [{ row, facts: candidateOf(readContest(parts, now), now) }] : [];
  });
  const [first] = contests;
  if (!first) return undefined;
  const next = chooseNextContest(contests, ({ facts }) => facts, knownOwnRating(), now)?.contest ?? first;
  const others = contests
    .filter((contest) => contest !== next)
    .toSorted((a, b) => (a.facts.startsAt ?? 0) - (b.facts.startsAt ?? 0));
  const rows = [next, ...others].map(({ row }) => row);
  const hasMoved = rows.some((row, place) => row !== contests[place]?.row);
  orders.set(card, { lead: next.row, native: hasMoved ? [...card.childNodes] : null });
  if (hasMoved) {
    const places = contests.map(({ row }) => {
      const place = document.createComment('');
      row.replaceWith(place);
      return place;
    });
    for (const [i, place] of places.entries()) place.replaceWith(rows[i] ?? '');
  }
  return next.row;
}

/**
 * Lays out one contest of the "Pay attention" box. The next contest of the user is the lead: its emblem, name and facts,
 * the countdown and the button. Each later one is a row of two lines. Codeforces' own nodes are moved, never copied: its
 * script holds the countdown and the help mark, so the native time runs on out of sight.
 */
function drawContest(phase: HTMLElement): void {
  const row = phase.parentElement;
  const card = row?.parentElement;
  if (!row || !card || drawn.has(row)) return;
  const native = nativePartsOf(row);
  if (!native) return;
  const { link, register, time } = native;
  const now = Date.now();
  const isLead = orderContests(card, now) === row;
  const undo: Undo[] = [];
  const original = [...row.childNodes];
  const contest = readContest(native, now);

  if (register) {
    reword(register.firstChild, 'Register now', 'Register', undo);
    setAttribute(register, 'class', `${register.className} oc-aside-contest__do`.trim(), undo);
    setAttribute(register, 'aria-label', `Register for ${contest.name.raw}`, undo);
  }
  const more = original.filter(
    (node) =>
      ![phase, link, time, register].includes(node as HTMLElement) &&
      !(node instanceof HTMLBRElement) &&
      (node instanceof Element || (node instanceof Text && Boolean(node.data.trim()))),
  );
  drawName(link, contest.name, undo);
  const note = noteOf(more, isLead, undo);
  const action = actionOf(contest, register, isLead);
  const hidden = el('div', { class: 'oc-aside-contest__native', hidden: true });
  hidden.append(phase, ...(time ? [time] : []));
  const emblem = contestEmblem(contest.name);
  const parts = isLead ? drawLead(contest, action, note, now) : drawLater(contest, action, note, now);
  row.prepend(emblem, link, ...parts, hidden);
  setAttribute(row, CONTEST_ATTRIBUTE, contest.phase, undo);
  if (isLead) {
    setAttribute(row, LEAD_ATTRIBUTE, '', undo);
    setAttribute(card, CARD_ATTRIBUTE, '', undo);
    if (card.parentElement) drawTitle(card.parentElement, undo);
  }
  startCountdowns();
  undo.push(() => {
    row.append(...original);
    for (const part of [emblem, hidden, ...parts]) part.remove();
  });
  drawn.set(row, undo);
}

/** Draws the contests of the "Pay attention" box as one card, on every page with an aside that shows the box. */
export const asideContests: SkinAdapter = {
  name: 'aside-contests',
  selector: '#sidebar > .sidebox > div > div > .contest-state-phase:first-child',
  reason:
    'The emblem and the facts follow from the words of the name, and Codeforces writes the state, the name, the time and the action as loose nodes in another order.',
  looks: 'skinned',
  when: 'parsed',
  adapt: drawContest,
  revert(phase) {
    const row = phase.closest(`[${CONTEST_ATTRIBUTE}]`);
    const undo = row && drawn.get(row);
    if (!undo) return;
    drawn.delete(row);
    for (const step of undo.reverse()) step();
    const card = row.parentElement;
    if (!card || card.querySelector(`:scope > [${CONTEST_ATTRIBUTE}]`)) return;
    card.append(...(orders.get(card)?.native ?? []));
    orders.delete(card);
  },
};
