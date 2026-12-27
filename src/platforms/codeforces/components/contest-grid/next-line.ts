import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import type { ContestFacts } from '@/platforms/codeforces/components/contest-card/contest-facts';
import { countdown, startCountdowns } from '@/platforms/codeforces/components/contest-card/countdown';
import { contestEmblem } from '@/platforms/codeforces/components/contest-card/emblem';
import { mainAction, nextContests, titleWords } from '@/platforms/codeforces/components/contest-card/hero';
import { isRatedFor } from '@/platforms/codeforces/contest-name';
import { contestsLayout, onContestsLayoutChanged } from '@/platforms/codeforces/contests-layout';
import { knownOwnRating, onOwnRatingChanged } from '@/platforms/codeforces/own-rating';

import { readGridView, storeGridView } from './grid-view-state';

/** The one contest the line names: of divisions that start together the user's own, else the one rated for the user. */
export function nextOne(
  upcoming: readonly ContestFacts[],
  rating: number | null,
  now = Date.now(),
): ContestFacts | null {
  const group = nextContests(upcoming, rating, now)?.group ?? [];
  return (
    group.find(({ registered }) => registered) ??
    group.find(({ name }) => rating !== null && isRatedFor(name.raw, rating)) ??
    group[0] ??
    null
  );
}

function timeWords(facts: ContestFacts, now: number, redraw: () => void): HTMLElement | null {
  const { startsAt, endsAt } = facts;
  const count = (until: number): HTMLElement => countdown(until, redraw, { class: 'oc-contest-next__count' });
  if (startsAt !== null && startsAt > now)
    return el('span', { class: 'oc-contest-next__time' }, [count(startsAt), el('i', null, ' until start')]);
  if (endsAt === null) return null;
  return endsAt > now
    ? el('span', { class: 'oc-contest-next__time' }, [
        el('span', { class: 'oc-contest-next__live' }, 'Running, '),
        count(endsAt),
        el('i', null, ' left'),
      ])
    : el('span', { class: 'oc-contest-next__time' }, 'Finished');
}

/** The action of the contest card, as the one primary button while there is something to do, and nothing once registration is closed. */
function lineAction(facts: ContestFacts, now: number): HTMLElement | null {
  const hasStarted = facts.startsAt !== null && facts.startsAt <= now;
  if (facts.phase === 'closed' && !hasStarted) return null;
  const action = mainAction(facts, false, now);
  const isOver = facts.endsAt !== null && facts.endsAt <= now;
  if (action instanceof HTMLAnchorElement && !isOver) action.classList.add('oc-button--primary');
  return action;
}

function setUnfolded(isOpen: boolean): void {
  document.documentElement.toggleAttribute('data-oc-contest-upcoming-open', isOpen);
}

/** "5 upcoming". A contest that runs is not one of them, so a list with nothing else says "1 running". */
function totalWords(contests: readonly ContestFacts[], now: number): string {
  const running = contests.filter(({ phase, startsAt }) => phase === 'running' || (startsAt ?? now + 1) <= now).length;
  const ahead = contests.length - running;
  return ahead ? `${String(ahead)} upcoming` : `${String(running)} running`;
}

function drawLine(upcoming: readonly ContestFacts[], redraw: () => void): HTMLElement | null {
  const now = Date.now();
  // A round that runs has its name here when nothing else is ahead, also for a person who is not registered.
  const next = nextOne(upcoming, knownOwnRating(), now) ?? upcoming.find(({ phase }) => phase === 'running');
  // Without a contest to name there is no line, and so no button that opens the list in Grid.
  setUnfolded(!next || readGridView().upcoming);
  if (!next) return null;
  const isOpen = readGridView().upcoming;
  const total = totalWords(upcoming, now);
  const fold = el(
    'button',
    {
      type: 'button',
      class: 'oc-contest-next__more',
      'aria-expanded': String(isOpen),
      'data-oc-works-alone': 'grid-upcoming',
      onclick: byUser(() => {
        const open = fold.getAttribute('aria-expanded') !== 'true';
        fold.setAttribute('aria-expanded', String(open));
        storeGridView({ upcoming: open });
        setUnfolded(open);
      }),
    },
    total,
  );
  const action = lineAction(next, now);
  return el('section', { class: 'oc oc-contest-next', 'aria-label': 'Next contest' }, [
    contestEmblem(next.name),
    el(
      'a',
      { class: 'oc-contest-next__name', href: `/contest/${String(next.id)}`, title: next.name.raw },
      titleWords(next),
    ),
    timeWords(next, now, redraw),
    action && el('span', { class: 'oc-contest-next__action' }, action),
    fold,
    // Table shows the list under the line, so there is nothing to unfold.
    el('span', { class: 'oc-contest-next__total' }, total),
  ]);
}

/**
 * Puts one line with the next contest over `list`, the upcoming contests, in Grid and Table; Lineup and Board have a
 * card of the next contest instead. Returns what takes it away.
 */
export function followNextLine(list: Element, upcoming: readonly ContestFacts[]): () => void {
  let node: ChildNode | null = null;
  let isGone = false;
  const draw = (): void => {
    if (isGone || ['lineup', 'board'].includes(contestsLayout() ?? 'lineup')) return;
    const line: ChildNode = drawLine(upcoming, draw) ?? document.createComment('oc-contest-next');
    if (node) node.replaceWith(line);
    else list.before(line);
    node = line;
    startCountdowns();
  };
  const drawOnFirstChoice = (): void => {
    if (!node) draw();
  };
  onContestsLayoutChanged(drawOnFirstChoice);
  // The rating chooses among divisions that start together. The line keeps its height.
  const stopFollowingRating = onOwnRatingChanged(draw);
  draw();
  return () => {
    isGone = true;
    stopFollowingRating();
    node?.remove();
  };
}
