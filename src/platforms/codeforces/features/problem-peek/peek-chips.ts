import { el } from '@/core/dom/create-element';
import { abilityNow, solveProbability, type StoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { rankColor } from '@/platforms/codeforces/ranks';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { ratingDisplayOf, ratingLevelChip } from '@/platforms/codeforces/ui/rating-level';
import type { Settings } from '@/settings/settings';

/** What the chips know about the user and the problemset. */
export interface PeekData {
  readonly settings: Settings;
  /** Problemset problems by key; null until loaded. */
  readonly problems: ReadonlyMap<string, ProblemsetProblem> | null;
  /** The user's progress by problem key; null while their submissions are not known. */
  readonly progress: ReadonlyMap<string, ProblemProgress> | null;
  readonly ability: StoredAbility | null;
}

/** Status, rating, solve chance, usual solve time and a tag toggle for the problem with `key`. */
export function statusChips(key: string, data: PeekData): HTMLElement {
  const { settings, problems, progress, ability } = data;
  const problem = problems?.get(key);
  const mine = progress?.get(key);
  const solved = !!mine?.solvedAt;
  const chips: HTMLElement[] = [];
  if (progress)
    chips.push(
      !mine
        ? el('span', { class: 'oc-badge' }, 'Not tried yet')
        : solved
          ? el('span', { class: 'oc-badge oc-badge--ok' }, 'Solved')
          : el('span', { class: 'oc-badge oc-badge--bad' }, `Tried ${mine.tries}×`),
    );
  const display = ratingDisplayOf(settings, solved);
  if (problem?.rating && display === 'color') chips.push(ratingLevelChip(problem.rating));
  if (problem?.rating && display === 'shown') {
    chips.push(
      el(
        'span',
        { class: 'oc-badge oc-peek-rating', style: { '--rank': rankColor(problem.rating) } },
        String(problem.rating),
      ),
    );
    if (!solved && ability) {
      const now = abilityNow(ability);
      const chance = solveProbability(ability, problem.rating);
      const vague = now.sd > 250;
      const chanceInk = vague
        ? 'var(--site-text-3)'
        : chance >= 0.7
          ? 'var(--site-ok)'
          : chance >= 0.3
            ? 'var(--site-warn)'
            : 'var(--site-text-2)';
      if (settings.solveChance) {
        chips.push(
          el(
            'span',
            {
              class: 'oc-badge',
              style: { color: chanceInk },
              title: `Chance to solve a ${problem.rating} problem in a contest`,
            },
            `${Math.round(100 * chance)}% solve chance`,
          ),
        );
      }
      const speed = ability.speed;
      if (speed && chance >= 0.15) {
        const tagsShown = settings.hideTags ? [] : problem.tags;
        const offsets = tagsShown.flatMap((tag) => {
          const offset = speed.tags[tag];
          return offset === undefined ? [] : [offset];
        });
        const logMinutes =
          speed.a +
          (speed.b * (problem.rating - now.m)) / 100 +
          (offsets.length ? offsets.reduce((x, y) => x + y, 0) / offsets.length : 0);
        chips.push(
          el(
            'span',
            { class: 'oc-badge', title: 'Your usual solve time for this rating in a contest' },
            `about ${Math.round(Math.exp(logMinutes))} min`,
          ),
        );
      }
    }
  }
  const tags = (problem?.tags ?? []).filter((tag) => !tag.startsWith('*'));
  if (tags.length) {
    const list = el('span', { class: 'oc-peek-tags', hidden: true }, tags.join(' · '));
    const count = `${tags.length} ${tags.length === 1 ? 'tag' : 'tags'}`;
    const toggle = (event: MouseEvent): void => {
      const open = list.hidden;
      list.hidden = !open;
      if (event.currentTarget instanceof Element) event.currentTarget.setAttribute('aria-expanded', String(open));
    };
    chips.push(
      settings.hideTags
        ? el(
            'button',
            {
              class: 'oc-veil oc-veil--tags',
              type: 'button',
              title: 'Tags are hidden. Click to show them.',
              'aria-label': `${count} hidden. Show tags`,
              'aria-expanded': 'false',
              'data-oc-works-alone': 'peek-hidden-tags',
              onclick: toggle,
            },
            tags.map(() => el('i', {})),
          )
        : el(
            'button',
            {
              class: 'oc-chip',
              type: 'button',
              'aria-expanded': 'false',
              'data-oc-works-alone': 'peek-tags',
              onclick: toggle,
            },
            count,
          ),
      list,
    );
  }
  return el('div', { class: 'oc-peek-chips' }, chips);
}
