/** What My practice shows before data, without data and after a failed read. */
import { type Children, el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { timeAgo } from '@/core/format/time';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { Filter } from './timeline';

const PULSE_ICON = ['M3 12h4l3-8 4 16 3-8h4'];
const USER_ICON = ['M20 21a8 8 0 0 0-16 0', 'M12 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'];
const CLOUD_ICON = ['M12 8v5', 'M12 16.5v.01', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'];

function card(icon: readonly string[], title: string, text: string, actions: Children): HTMLElement {
  return el(
    'div',
    { class: 'oc-practice__card oc-practice__state' },
    el('div', { class: 'oc-empty' }, [
      el('div', { class: 'oc-empty__mark' }, lineIcon(icon, 20)),
      el('h2', { class: 'oc-empty__title' }, title),
      el('div', { class: 'oc-empty__text' }, text),
      el('div', { class: 'oc-practice__state-actions' }, actions),
    ]),
  );
}

export const emptyCard = (): HTMLElement =>
  card(
    PULSE_ICON,
    'Your practice shows here',
    'Solve or try a problem, or take part in a contest. Each contest becomes one row, each problem its own.',
    [
      el('a', { class: 'oc-button oc-button--primary', href: '/problemset' }, 'Open the problemset'),
      el('a', { class: 'oc-button', href: '/contests' }, 'See contests'),
    ],
  );

export const signedOutCard = (hasLocalWork: boolean): HTMLElement =>
  card(
    USER_ICON,
    'Sign in to Codeforces',
    `My practice reads your own submissions.${hasLocalWork ? ' Notes and timers saved in this browser still show below.' : ''}`,
    el(
      'a',
      {
        class: 'oc-button oc-button--primary',
        href: `/enter?back=${encodeURIComponent(location.pathname + location.search + location.hash)}`,
      },
      'Enter',
    ),
  );

const tryAgain = (className: string, reload: () => void): HTMLElement =>
  el('button', { type: 'button', class: className, onclick: byUser(reload) }, 'Try again');

export const errorCard = (reason: string, reload: () => void): HTMLElement =>
  card(CLOUD_ICON, 'Submissions did not load', reason, tryAgain('oc-button', reload));

export const staleNotice = (loadedAt: number, reload: () => void): HTMLElement =>
  el('div', { class: 'oc-practice__notice', role: 'status' }, [
    el('span', {}, `Codeforces did not answer. Showing what was loaded ${timeAgo(loadedAt)}.`),
    tryAgain('oc-button oc-button--sm', reload),
  ]);

const NOTHING_WORDS: Readonly<Record<Filter, readonly [title: string, text: string]>> = {
  all: ['Nothing here yet', 'Problems you try and contests you take part in show here.'],
  contests: ['No contests yet', 'Official, unofficial, virtual and gym runs show here, one row each.'],
  problems: ['No single problems yet', 'Problems you try outside a contest show here, one row each.'],
  open: ['Nothing left open', 'Problems you tried, noted or worked on and did not solve wait here.'],
};

/** The log column when the filter leaves nothing. */
export function nothingHere(filter: Filter): HTMLElement {
  const [title, text] = NOTHING_WORDS[filter];
  return el(
    'div',
    { class: 'oc-practice__card oc-practice__state' },
    el('div', { class: 'oc-empty' }, [
      el('h2', { class: 'oc-empty__title' }, title),
      el('div', { class: 'oc-empty__text' }, text),
    ]),
  );
}

const bone = (width: string, className = ''): HTMLElement =>
  el('span', { class: `oc-skeleton oc-practice__bone ${className}`, style: { width } });

const boneRow = (type: 'run' | 'problem', width: string): HTMLElement =>
  el('div', { class: 'oc-practice__row', 'data-row': type, 'data-width': 's' }, [
    bone('', type === 'run' ? 'oc-practice__bone--emblem' : 'oc-practice__bone--glyph'),
    el('div', { class: 'oc-practice__text' }, [
      el('span', { class: 'oc-practice__bone-line' }, bone(width)),
      type === 'run' && el('span', { class: 'oc-practice__bone-line oc-practice__meta' }, bone('28%')),
    ]),
    type === 'run'
      ? el(
          'div',
          { class: 'oc-practice__marks' },
          Array.from({ length: 6 }, () => bone('', 'oc-practice__bone--mark')),
        )
      : el('div', { class: 'oc-practice__facts' }, bone('56px')),
    el('span', { class: 'oc-practice__end' }, bone('28px')),
  ]);

const boneCard = (...rows: readonly HTMLElement[]): HTMLElement =>
  el('div', { class: 'oc-practice__card oc-practice__rows' }, rows);

const boneDay = (title: string, cards: readonly HTMLElement[]): HTMLElement =>
  el('section', { class: 'oc-practice__day' }, [el('div', { class: 'oc-practice__day-head' }, bone(title)), ...cards]);

/**
 * The first visit: nothing is stored, so the page shows its shape until the submissions arrive, part by part. `tools` is
 * the row of filters of the log itself, so the row that shows first is the one that stays.
 */
export const loadingShape = (withAside: boolean, tools: HTMLElement): HTMLElement =>
  el('div', { class: 'oc-practice__loading oc-practice__columns', 'data-single': withAside ? null : '' }, [
    el('div', { class: 'oc-practice__log' }, [
      tools,
      el('div', { class: 'oc-practice__next', role: 'status' }, [
        el('span', { class: 'oc-practice__loading-text' }, [
          el('span', { class: 'oc-spinner', 'aria-hidden': 'true' }),
          'Loading your submissions from Codeforces. This happens once.',
        ]),
      ]),
      el('div', { class: 'oc-practice__list', 'aria-hidden': 'true' }, [
        boneDay('120px', [
          boneCard(boneRow('run', '46%')),
          boneCard(boneRow('problem', '38%'), boneRow('problem', '30%')),
        ]),
        boneDay('96px', [boneCard(boneRow('run', '58%')), boneCard(boneRow('problem', '34%'))]),
      ]),
    ]),
    withAside &&
      el('div', { class: 'oc-practice__aside', 'aria-hidden': 'true' }, [
        el('section', {}, [
          el('div', { class: 'oc-practice__aside-head' }, bone('72px')),
          el(
            'div',
            { class: 'oc-practice__card' },
            ['60%', '48%', '54%'].map((width) =>
              el('div', { class: 'oc-practice__open' }, [
                bone('', 'oc-practice__bone--glyph'),
                el('span', { class: 'oc-practice__bone-line' }, bone(width)),
                el('span', { class: 'oc-practice__bone-line oc-practice__open-facts' }, bone('70%')),
              ]),
            ),
          ),
        ]),
      ]),
  ]);
