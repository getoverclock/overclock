import { formatShortDate } from '@/core/format/time';

import { type GraphContest, rankAt } from './model';

export function html<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** The rank role a rating's handle color uses, as the hover card's `data-oc-rank` names it. */
function cardRank(rating: number): string {
  return rankAt(rating)
    .color.replace(/^--(oc-)?rank-/, '')
    .replace('legendary', 'black');
}

function signed(change: number): string {
  return change > 0 ? `+${String(change)}` : String(change);
}

function stat(value: Node | string, label: string, rank?: string): HTMLElement {
  const box = html('span', 'oc-graph-card-stat');
  const number = html('b', 'oc-graph-card-value');
  number.append(value);
  if (rank) number.dataset.ocRank = rank;
  box.append(number, html('span', 'oc-graph-card-label', label));
  return box;
}

const changesTitle = ({ rated, rating, change }: GraphContest): boolean =>
  rated && rankAt(rating - change) !== rankAt(rating);

/** A graph narrower than this has the small card, with one line for the name. */
export const NARROW_GRAPH = 480;

/**
 * The room the card of a contest needs, from the sizes in `kit/chart.css`. It is worked out from the text, because
 * measuring the card would lay the page out at every point the pointer passes.
 */
export function cardSize(contest: GraphContest, graphWidth: number): { width: number; height: number } {
  const title = changesTitle(contest) ? 24 : 0;
  if (graphWidth < NARROW_GRAPH) return { width: 200, height: 111 + title };
  return { width: 300, height: (contest.name.length > 28 ? 153 : 131) + title };
}

/** The longest rank name that fits one line of the small card after "New title". */
const SHORT_TITLE = 16;

/** Fills the hover card of a contest: date and name, then place, signed change, old to new rating, and the title it changed to. */
export function fillContestCard(card: HTMLElement, contest: GraphContest, small = false): void {
  const before = contest.rating - contest.change;
  const change = stat(contest.rated ? signed(contest.change) : 'Unrated', 'Change');
  change.dataset.ocChange = !contest.rated || contest.change === 0 ? 'none' : contest.change > 0 ? 'up' : 'down';
  const rating = document.createDocumentFragment();
  if (contest.rated) rating.append(html('span', 'oc-graph-card-from', `${String(before)} \u2192 `));
  rating.append(String(contest.rating));
  const stats = html('div', 'oc-graph-card-stats');
  stats.append(
    stat(contest.place < 0 ? '-' : String(contest.place), 'Place'),
    change,
    stat(rating, 'Rating', cardRank(contest.rating)),
  );
  card.replaceChildren(
    html('div', 'oc-graph-card-date', formatShortDate(new Date(contest.time), new Date())),
    html('div', 'oc-graph-card-name', contest.name),
    stats,
  );
  const title = rankAt(contest.rating);
  if (changesTitle(contest)) {
    // Half the height of Recent contests on a phone holds the small card with one title line, not with two.
    const nameOnly = small && title.title.length > SHORT_TITLE;
    const words = contest.change < 0 ? 'Now ' : 'New title ';
    const line = html('div', 'oc-graph-card-title', nameOnly ? '' : words);
    const name = html('b', 'oc-graph-card-value', title.title);
    name.dataset.ocRank = cardRank(contest.rating);
    line.append(name);
    card.append(line);
  }
}

// One formatter for the whole graph: a new one per contest takes 20 ms of a 400 contest history.
const SPOKEN_DATE = new Intl.DateTimeFormat('en', { year: 'numeric', month: 'short', day: 'numeric' });

/** A contest in one sentence, for the name of its point. */
export function describeContest(contest: GraphContest): string {
  const result = contest.rated
    ? `place ${String(contest.place)}, rating ${String(contest.rating - contest.change)} to ${String(contest.rating)} (${signed(contest.change)})`
    : `unrated, rating ${String(contest.rating)}`;
  return `${contest.name}, ${SPOKEN_DATE.format(contest.time)}, ${result}`;
}
