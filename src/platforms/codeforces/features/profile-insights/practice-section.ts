import { el } from '@/core/dom/create-element';
import { createSeededRandom } from '@/core/math/random';
import {
  abilityNow,
  type PreparedModel,
  prepareModel,
  solveProbability,
} from '@/platforms/codeforces/analytics/skill-model';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { problemUrl } from '@/platforms/codeforces/problem-url';
import { PROBLEM_RATINGS } from '@/platforms/codeforces/ranks';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';

import { shuffleIcon } from './icons';
import { currentRating, findProgress, type ProfilePanel } from './panel-state';
import { formatCount, ratingBadge, skeletonRows } from './panel-widgets';
import { levelBand, topicsFewestFirst } from './topics-section';

/** Above this error in rating points the model does not know the level well enough for a sentence. */
const MAX_UNSURE = 250;
const TOPICS_SHOWN = 5;

/** Six unsolved problems in the band, drawn at random with more weight on the topics in `fewest` and popular problems. */
export function pickPracticeProblems(
  problemset: readonly ProblemsetProblem[],
  find: (problem: ProblemsetProblem) => ProblemProgress | undefined,
  band: readonly [number, number],
  fewest: readonly string[],
  seed: number,
): { problem: ProblemsetProblem; hits: string[] }[] {
  const [low, high] = band;
  let pool = problemset.filter(
    (p) => p.rating >= low && p.rating <= high && !find(p)?.solvedAt && !p.tags.includes('*special'),
  );
  const fresh = pool.filter((p) => p.contestId >= 1200);
  if (fresh.length >= 30) pool = fresh;
  const random = createSeededRandom(seed);
  return pool
    .map((problem) => {
      const hits = problem.tags.filter((t) => fewest.includes(t));
      const weight =
        (1 + 2.5 * hits.length) * (find(problem) ? 0.6 : 1) * (0.6 + Math.log10(10 + problem.solvedCount) / 5);
      return { problem, hits, score: Math.pow(random(), 1 / weight) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}

/** The rating whose problems the user solves in about half of the contests; null while the model is unsure. */
export function halfChanceRating({ ability, traj }: Pick<PreparedModel, 'ability' | 'traj'>): number | null {
  if (traj.length < 3 || abilityNow(ability).sd > MAX_UNSURE) return null;
  const distance = (rating: number): number => Math.abs(solveProbability(ability, rating) - 0.5);
  const nearest = PROBLEM_RATINGS.toSorted((a, b) => distance(a) - distance(b))[0];
  return nearest !== undefined && distance(nearest) < 0.1 ? nearest : null;
}

/** Subtitle of the practice section. */
export function practiceSubtitle(panel: ProfilePanel): string {
  const [low, high] = levelBand(panel);
  const isLevelKnown = currentRating(panel) > 0;
  if (panel.settings.ratingDisplay !== 'shown') {
    return isLevelKnown ? 'unsolved problems near your level' : 'unsolved problems to start with';
  }
  return isLevelKnown
    ? `unsolved problems near your level, ${low} to ${high}`
    : `unsolved problems rated ${low} to ${high}, to start with`;
}

/** "Next practice": the topics solved least and six picks, on the user's own profile. */
export function practiceSection(panel: ProfilePanel): (Element | null)[] {
  const { data, settings, ui } = panel;
  const problemset = data.ps;
  const progress = data.sum?.problems ?? [];
  if (!problemset) return [skeletonRows(2)];
  const [low, high] = levelBand(panel);
  const find = findProgress(panel, data.sum);
  const fewest = currentRating(panel) ? (topicsFewestFirst(progress, [low, high])?.slice(0, TOPICS_SHOWN) ?? []) : [];
  const picks = pickPracticeProblems(
    problemset,
    find,
    [low, high],
    fewest.map(({ tag }) => tag),
    ui.seed,
  );
  const model = prepareModel({ handle: panel.handle, viewingSelf: panel.viewingSelf, D: data });
  const half = model && currentRating(panel) && settings.ratingDisplay === 'shown' ? halfChanceRating(model) : null;
  return [
    el('div', { class: 'oc-weak' }, [
      fewest.length ? el('span', { class: 'oc-weak-label' }, 'Solved least near your level') : null,
      el(
        'div',
        { class: 'oc-weak-chips' },
        fewest.map(({ tag, solved }) =>
          el(
            'a',
            {
              class: 'oc-chip',
              href: `/problemset?tags=${encodeURIComponent(tag)},${low}-${high}`,
              target: '_blank',
              title: `You solved ${solved} ${tag} problems near your level`,
            },
            `${tag} · ${solved} solved`,
          ),
        ),
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'oc-button oc-button--ghost oc-button--xs',
          'data-focus-key': 'practice-shuffle',
          'data-oc-works-alone': 'shuffle-practice',
          onclick: () => {
            ui.seed++;
            panel.render();
          },
        },
        [shuffleIcon(), 'Shuffle'],
      ),
    ]),
    half === null
      ? null
      : el('p', { class: 'oc-blocknote' }, `In contests you solve about half of the problems rated ${half}.`),
    el(
      'div',
      { class: 'oc-practice-picks' },
      picks.map(({ problem, hits }) =>
        el('a', { class: 'oc-pcard', href: problemUrl(problem), target: '_blank' }, [
          el('div', { class: 'oc-pcard-top' }, [
            el('span', { class: 'oc-pcard-key' }, problem.key),
            ratingBadge(problem.rating, settings.ratingDisplay),
          ]),
          el('div', { class: 'oc-pcard-name' }, problem.name),
          el(
            'div',
            { class: 'oc-pcard-tags' },
            settings.hideTags
              ? 'tags hidden'
              : problem.tags.slice(0, 4).map((t) => el('span', { class: hits.includes(t) ? 'is-weak' : '' }, t)),
          ),
          el(
            'div',
            { class: 'oc-pcard-foot' },
            `${formatCount(problem.solvedCount)} solved${find(problem) ? ' · you tried this' : ''}`,
          ),
        ]),
      ),
    ),
  ];
}
