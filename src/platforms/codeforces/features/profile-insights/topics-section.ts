import { el } from '@/core/dom/create-element';
import { practiceBand } from '@/platforms/codeforces/practice-band';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { ratingRangeFor } from '@/platforms/codeforces/ui/rating-level';

import { currentRating, type ProfilePanel } from './panel-state';
import { emptyState, topicVar } from './panel-widgets';

/** The topics that people train on purpose. Rare ones, such as games or interactive, are not among them. */
const TRAINED_TOPICS = [
  'greedy',
  'math',
  'implementation',
  'constructive algorithms',
  'dp',
  'brute force',
  'data structures',
  'binary search',
  'sortings',
  'number theory',
  'graphs',
  'strings',
  'two pointers',
  'dfs and similar',
  'bitmasks',
  'combinatorics',
  'trees',
  'dsu',
  'shortest paths',
];

const TOPICS_SHOWN = 8;
/** With fewer solves near the level a low count says little about a topic. */
const MIN_SOLVES = 30;

/** The "near my level" range of the profile's user: whole levels while numbers do not show. */
export const levelBand = (panel: ProfilePanel): readonly [number, number] =>
  ratingRangeFor(panel.settings, ...practiceBand(currentRating(panel)));

/** Solves within `band` for each trained topic, fewest first; null with too few solves to compare topics. */
export function topicsFewestFirst(
  problems: readonly ProblemProgress[],
  [low, high]: readonly [number, number],
): { tag: string; solved: number }[] | null {
  const near = problems.filter((p) => p.solvedAt && p.rating >= low && p.rating <= high);
  if (near.length < MIN_SOLVES) return null;
  return TRAINED_TOPICS.map((tag) => ({ tag, solved: near.filter((p) => p.tags.includes(tag)).length })).toSorted(
    (a, b) => a.solved - b.solved,
  );
}

/** "Topics near your level": the trained topics with the fewest solves, with the note of the title row. */
export function topicsSection(panel: ProfilePanel): { note: string | null; body: HTMLElement } {
  if (!currentRating(panel)) return { note: null, body: emptyState('Shows after your first rated contest.') };
  const [low, high] = levelBand(panel);
  const topics = topicsFewestFirst(panel.data.sum?.problems ?? [], [low, high]);
  if (!topics) {
    return {
      note: null,
      body: emptyState(`Solve ${MIN_SOLVES} problems rated ${low} to ${high} to see which topics you solved least.`),
    };
  }
  const most = Math.max(1, ...topics.map(({ solved }) => solved));
  const body = el('div', { class: 'oc-insight' }, [
    el('table', { class: 'oc-table oc-table--dense oc-topics' }, [
      el('thead', {}, el('tr', {}, [el('th', {}, 'Topic'), el('th', { class: 'oc-table__num' }, 'Solved')])),
      el(
        'tbody',
        {},
        topics.slice(0, TOPICS_SHOWN).map(({ tag, solved }) =>
          el('tr', { style: { '--topic': topicVar(tag) } }, [
            el(
              'td',
              {},
              el(
                'a',
                {
                  class: 'oc-topic',
                  href: `/problemset?tags=${encodeURIComponent(tag)},${low}-${high}`,
                  target: '_blank',
                  title: `${tag} problems rated ${low} to ${high}`,
                },
                [el('i', { class: 'oc-topic__mark' }), tag],
              ),
            ),
            el(
              'td',
              {},
              el('div', { class: 'oc-topics__count' }, [
                el(
                  'div',
                  { class: 'oc-meter oc-meter--topic' },
                  el('i', { style: { width: `${(100 * solved) / most}%` } }),
                ),
                el('span', {}, solved),
              ]),
            ),
          ]),
        ),
      ),
    ]),
  ]);
  return { note: `${low} to ${high}, fewest solved first`, body };
}
