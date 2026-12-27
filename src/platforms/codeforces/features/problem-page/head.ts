import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { formatDate } from '@/core/format/time';
import type { StoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import { contestProblems } from '@/platforms/codeforces/contest-problems';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import { rankColor } from '@/platforms/codeforces/ranks';
import { isRatingTag, pageProblemRating } from '@/platforms/codeforces/rating-tag';
import { readingWidthToggle } from '@/platforms/codeforces/reading-width';
import { currentHandle } from '@/platforms/codeforces/session';
import { isSettingOff } from '@/platforms/codeforces/settings-ui/setting-features';
import { followKeyHints } from '@/platforms/codeforces/shortcut-keys';
import type { ProblemProgress } from '@/platforms/codeforces/submission-summary';
import { ratingDisplayOf, ratingLevelChip, ratingLevelWord } from '@/platforms/codeforces/ui/rating-level';
import { solveForecast } from '@/platforms/codeforces/ui/solve-chance';
import { VERDICT_LABELS } from '@/platforms/codeforces/verdicts';
import { count } from '@/telemetry/count';

import type { ProblemPageContext } from './context';
import { favouriteButton } from './favourite-button';
import { chevronIcon, penIcon, zenIcon } from './icons';
import { verdictChipText } from './verdict-text';

interface SidebarTag {
  readonly name: string;
  readonly title: string;
}

/** What the head shows about the signed-in user once their submissions are known. */
export interface ProblemHeadState {
  /** `null`: not tried. `undefined`: their submissions did not load, so nothing is said. */
  readonly progress: ProblemProgress | null | undefined;
  readonly solved: boolean;
  readonly ability: StoredAbility | null | undefined;
}

/** Overclock's part of the problem head. Every part exists from the first paint, so content that arrives later moves nothing. */
export interface ProblemHead {
  readonly root: HTMLElement;
  /** Fills the state line once the user's progress on the problem is known. */
  showState(state: ProblemHeadState): void;
}

/**
 * The head of the problem page: the crumb row with the neighbouring problems, the tools (the timer and the note
 * button join the Save button there), and the state line (your status, rating, solve forecast, tags). A hidden rating
 * is left out until the setting is off or the problem is solved, and the color mode shows its level without a
 * forecast; hidden tags are veils that reveal on a click. Redraws on the `oc-refresh` event. With the status bar turned
 * off (`quickLinks`) only the tools and the note stay.
 */
export function problemHead(context: ProblemPageContext): ProblemHead {
  const { problem } = context;
  const showsFacts = context.settings.quickLinks;
  const contest = document.querySelector<HTMLAnchorElement>('#sidebar .rtable th a');
  const boxes = [...document.querySelectorAll<HTMLElement>('#sidebar .tag-box')];
  const rating = pageProblemRating();
  const tags: SidebarTag[] = boxes
    .filter((box) => !isRatingTag(box))
    .map((box) => ({ name: box.textContent.trim(), title: box.title }));
  const shown = { tags: new Set<string>() };
  let state: ProblemHeadState | null = null;

  const facts = el('div', { class: 'oc-facts', 'data-oc-head-slot': 'facts' });
  const nav = el('nav', { class: 'oc-problem-head__nav', 'aria-label': 'Problems in this contest' });
  const handle = currentHandle();
  const flags = flagsOnPage();
  const zenToggle = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--sm oc-zen-toggle',
      type: 'button',
      'aria-pressed': 'false',
      onclick: byUser(() => {
        emitPageEvent('oc-zen-request');
      }),
    },
    [zenIcon(), 'Zen'],
  );
  followKeyHints((shown) => {
    zenToggle.title = `Zen mode: only the statement${shown ? ' (Z)' : ''}`;
  });
  const tools = el('span', { class: 'oc-problem-head__tools', 'data-oc-head-slot': 'title' }, [
    handle ? favouriteButton(problem, handle) : null,
    el('span', { class: 'oc-problem-head__view' }, readingWidthToggle('sm')),
    !isSettingOff(flags, 'zenMode') && zenToggle,
  ]);
  const tagList = el('div', { class: 'oc-tagpop__list' });
  const tagPopover = el('div', { class: 'oc oc-popover oc-tagpop', popover: 'auto', 'aria-label': 'Problem tags' }, [
    tagList,
  ]);
  const root = el('header', { class: 'oc oc-problem-head', 'data-oc-refresh': '' }, [
    el('div', { class: 'oc oc-problem-head__row', 'data-oc-head-slot': 'crumb' }, [
      showsFacts &&
        el('div', { class: 'oc-problem-head__crumb' }, [
          contest ? el('a', { class: 'oc-problem-head__link', href: contest.href }, contest.textContent.trim()) : null,
          contest ? el('span', { class: 'oc-problem-head__chevron' }, chevronIcon('right')) : null,
          el('span', { class: 'oc-problem-head__here' }, `Problem ${problem.index}`),
        ]),
      showsFacts && facts,
      showsFacts && nav,
      tools,
    ]),
    tagPopover,
    // The practice timer feature fills the note line; it exists from the first paint so the statement never moves.
    context.settings.notes && !flags.has(featureFlag('practice-timer'))
      ? el(
          'button',
          { class: 'oc oc-note-line is-empty', type: 'button', disabled: true, 'data-oc-head-slot': 'note' },
          [penIcon(), el('span', {}, 'Add a note')],
        )
      : null,
  ]);

  const autoReveal = (): boolean => !!state?.solved && context.settings.revealAfterSolve;
  const hiddenTags = (): SidebarTag[] =>
    context.settings.hideTags && !autoReveal() ? tags.filter((tag) => !shown.tags.has(tag.name)) : [];

  const drawTagList = (): void => {
    const hidden = hiddenTags();
    let hiddenNumber = 0;
    // The rebuild drops the focused chip, so a keyboard user would land on the page body.
    const active = document.activeElement;
    const focusedChip = active ? [...tagList.children].indexOf(active) : -1;
    const revealAll = tagPopover.querySelector<HTMLElement>('.oc-tagpop__all');
    const focusWasOnRevealAll = !!revealAll && revealAll === active;
    tagList.replaceChildren(
      ...tags.map((tag) =>
        hidden.includes(tag)
          ? el(
              'button',
              {
                class: 'oc-chip',
                type: 'button',
                title: 'Click to reveal this tag',
                'aria-label': 'Reveal a tag',
                'data-oc-works-alone': 'reveal-tag',
                onclick: () => {
                  shown.tags.add(tag.name);
                  count('spoiler.reveal_tags');
                  draw();
                },
              },
              `Tag ${++hiddenNumber}`,
            )
          : el(
              'a',
              { class: 'oc-chip', title: tag.title, href: `/problemset?tags=${encodeURIComponent(tag.name)}` },
              tag.name,
            ),
      ),
    );
    if (!hidden.length) revealAll?.remove();
    else if (!revealAll)
      tagPopover.append(
        el(
          'button',
          {
            class: 'oc-button oc-button--ghost oc-button--xs oc-tagpop__all',
            type: 'button',
            'data-oc-works-alone': 'reveal-all-tags',
            onclick: () => {
              for (const tag of tags) shown.tags.add(tag.name);
              count('spoiler.reveal_tags');
              draw();
            },
          },
          'Reveal all',
        ),
      );
    if (focusedChip >= 0) [...tagList.querySelectorAll<HTMLElement>('.oc-chip')][focusedChip]?.focus();
    else if (focusWasOnRevealAll && !hidden.length) tagList.querySelector<HTMLElement>('a, button')?.focus();
  };

  const openTags = (button: HTMLElement): void => {
    if (tagPopover.matches(':popover-open')) {
      tagPopover.hidePopover();
      return;
    }
    drawTagList();
    const rect = button.getBoundingClientRect();
    tagPopover.style.top = `${rect.bottom + 6}px`;
    tagPopover.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - 328))}px`;
    tagPopover.showPopover();
    tagPopover.querySelector<HTMLElement>('button, a')?.focus();
  };

  const draw = (): void => {
    if (!showsFacts) return;
    const { settings } = context;
    const display = ratingDisplayOf(settings, !!state?.solved);
    const items: HTMLElement[] = [];
    if (state?.progress !== undefined)
      items.push(el('span', { class: 'oc-facts__item' }, solveStatus(state.progress, state.solved)));
    if (rating && display === 'color')
      items.push(
        el('span', { class: 'oc-facts__item' }, [
          'Rating',
          // The lowest level carries its word on the chip.
          ...((chip) => [
            chip,
            chip.textContent ? null : el('span', { 'aria-hidden': 'true' }, ratingLevelWord(rating)),
          ])(ratingLevelChip(rating)),
        ]),
      );
    if (rating && display === 'shown') {
      items.push(
        el('span', { class: 'oc-facts__item' }, [
          'Rating',
          el('span', { class: 'oc-facts__rating', style: { '--oc-facts-rank': rankColor(rating) } }, String(rating)),
        ]),
      );
      if (state?.ability && !state.solved) {
        const visible = tags.filter((tag) => !hiddenTags().includes(tag));
        items.push(...forecastItems(state.ability, rating, visible, settings.solveChance));
      }
    }
    if (tags.length) {
      const hidden = hiddenTags();
      const count = `${tags.length} ${tags.length === 1 ? 'tag' : 'tags'}`;
      const button: HTMLElement = hidden.length
        ? el(
            'button',
            {
              class: 'oc-veil oc-veil--tags',
              type: 'button',
              'aria-haspopup': 'true',
              title: 'Tags are hidden. Open to reveal them one by one.',
              'aria-label': `${hidden.length} of ${count} hidden. Show tags`,
              'data-oc-works-alone': 'hidden-tags',
              onclick: () => {
                openTags(button);
              },
            },
            hidden.map(() => el('i', {})),
          )
        : el(
            'button',
            {
              class: 'oc-button oc-button--ghost oc-button--xs oc-facts__tags',
              type: 'button',
              'aria-haspopup': 'true',
              title: 'Show the tags',
              'data-oc-works-alone': 'tags-of-problem',
              onclick: () => {
                openTags(button);
              },
            },
            count,
          );
      items.push(el('span', { class: 'oc-facts__item' }, [hidden.length ? 'Tags' : null, button]));
    }
    facts.replaceChildren(...items);
    if (tagPopover.matches(':popover-open')) drawTagList();
  };

  if (showsFacts)
    void neighbourProblems(context).then(([previous, next]) => {
      nav.replaceChildren(
        ...[
          previous
            ? el(
                'a',
                {
                  class: 'oc-button oc-button--ghost oc-button--xs',
                  href: previous.href,
                  title: `Previous problem, ${previous.title}`,
                },
                [chevronIcon('left'), `Problem ${previous.index}`],
              )
            : null,
          next
            ? el(
                'a',
                {
                  class: 'oc-button oc-button--ghost oc-button--xs',
                  href: next.href,
                  title: `Next problem, ${next.title}`,
                },
                [`Problem ${next.index}`, chevronIcon('right')],
              )
            : null,
        ].filter((link) => link !== null),
      );
    });

  root.addEventListener('oc-refresh', draw);
  draw();
  return {
    root,
    showState(next) {
      state = next;
      draw();
    },
  };
}

interface NeighbourProblem {
  readonly index: string;
  readonly href: string;
  readonly title: string;
}

/** The problems before and after this one in its contest; `null` where none is known. */
async function neighbourProblems({ problem }: ProblemPageContext): Promise<(NeighbourProblem | null)[]> {
  const list = await contestProblems(problem);
  const at = list.findIndex((candidate) => candidate.index === problem.index);
  return [list[at - 1], list[at + 1]].map((neighbour) =>
    at < 0 || !neighbour
      ? null
      : {
          index: neighbour.index,
          href:
            problem.kind === 'problemset'
              ? `/problemset/problem/${problem.contestId}/${neighbour.index}`
              : `${problem.basePath}/problem/${neighbour.index}`,
          title: `${problem.contestId.toString()}${neighbour.index} ${neighbour.name}`,
        },
  );
}

function solveStatus(progress: ProblemProgress | null, solved: boolean): HTMLElement {
  if (!progress) return el('span', { class: 'oc-facts__state' }, 'Not tried yet');
  if (solved) {
    if (progress.lastOnPretests && progress.lastVerdict === 'OK')
      return el(
        'span',
        { class: 'oc-facts__state oc-facts__state--ok', title: 'The full tests run after the round' },
        'Pretests passed',
      );
    // The page of a group says that it is solved, and not when or after how many tries.
    if (!progress.triesBeforeAc) return el('span', { class: 'oc-facts__state oc-facts__state--ok' }, 'Solved');
    return el(
      'span',
      { class: 'oc-facts__state oc-facts__state--ok', title: `Solved on ${formatDate(progress.solvedAt)}` },
      progress.triesBeforeAc > 1 ? `Solved, ${progress.triesBeforeAc} tries` : 'Solved, first try',
    );
  }
  return el(
    'span',
    {
      class: 'oc-facts__state oc-facts__state--warn',
      title: `Last verdict: ${VERDICT_LABELS[progress.lastVerdict] ?? progress.lastVerdict}`,
    },
    `Tried, ${progress.tries} ${progress.tries === 1 ? 'submission' : 'submissions'}, ${verdictChipText(progress.lastVerdict)}`,
  );
}

/** The solve chance and, when the chance is not tiny, the expected solve time. */
function forecastItems(
  ability: StoredAbility,
  rating: number,
  visibleTags: readonly SidebarTag[],
  showSolveChance: boolean,
): HTMLElement[] {
  const forecast = solveForecast(
    ability,
    rating,
    visibleTags.map((tag) => tag.name),
  );
  const { percent, vague, time } = forecast;
  const items: HTMLElement[] = [];
  if (showSolveChance) {
    items.push(
      el(
        'span',
        {
          class: 'oc-facts__item',
          title: vague
            ? `About ${percent}%, but your ability estimate is ± ${Math.round(forecast.abilitySd)} after a long break. A contest or a virtual contest narrows it.`
            : `Chance you solve a ${rating} problem in a contest, from your solve ability ${Math.round(forecast.abilityMean)} ± ${Math.round(forecast.abilitySd)}`,
        },
        `${vague ? 'about ' : ''}${percent}% chance`,
      ),
    );
  }
  if (time) {
    items.push(
      el(
        'span',
        {
          class: 'oc-facts__item',
          title: `When you solve a ${rating} problem in a contest it takes you about ${time.middle} min; half of the time between ${time.low} and ${time.high} min. From ${time.samples} of your contest accepts${time.tagAdjusted ? ', adjusted for the visible tags' : ''}.`,
        },
        `about ${time.middle} min`,
      ),
    );
  }
  return items;
}
