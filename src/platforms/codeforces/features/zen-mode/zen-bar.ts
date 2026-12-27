import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser, onUserToggle } from '@/core/dom/user-gesture';
import { peekOfficialTotals, peekUserSummary } from '@/platforms/codeforces/api/queries';
import { contestProblems } from '@/platforms/codeforces/contest-problems';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import type { ProblemRoute } from '@/platforms/codeforces/page-routes';
import { currentHandle } from '@/platforms/codeforces/session';
import { contestTimeLeftLabel } from '@/platforms/codeforces/ui/contest-time-left';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { getSettings, saveSettings, type ZenItems } from '@/settings/settings';

import { barVisibility } from './bar-visibility';
import { type ProblemLetter, problemLetters } from './problem-letters';

/** The Zen bar of one problem page. */
export interface ZenBar {
  /**
   * Puts the bar on screen for Zen with `items`, or redraws it for new items. After a page load (`atLoad`) the bar
   * waits for the first key press or pointer move before it may hide.
   */
  show(items: ZenItems, atLoad?: boolean): void;
  /** Keeps a small button with the way out on screen until Zen turns off, also while the bar is hidden. */
  offerLeave(): void;
  /** Takes the bar away when Zen turns off and gives the head its tools back. */
  hide(): void;
}

const ZEN_ITEM_ROWS: readonly (readonly [item: keyof ZenItems, label: string, hint: string | null])[] = [
  ['problemLetters', 'Problem letters', null],
  ['timer', 'Problem timer', 'It keeps counting and saving when hidden.'],
  ['timerWhileReading', 'Keep the timer visible while reading', null],
  ['submitStrip', 'Submit strip', null],
  ['ratingAndTags', 'Rating and tags', null],
  ['hideBarWhileReading', 'Hide the bar while I read', 'It returns when the pointer reaches the top edge.'],
];

const CONTEST_ROWS: readonly (readonly [
  setting: 'contestTimeLine' | 'showMyRankInContest',
  label: string,
  hint: string | null,
])[] = [
  ['contestTimeLine', 'Contest time line', null],
  [
    'showMyRankInContest',
    'Show my rank during a contest',
    'We suggest keeping this off during a contest. Watching your rank adds pressure and does not help you solve the next problem.',
  ],
];

const LETTER_STATE_TEXT: Readonly<Record<ProblemLetter['state'], string>> = {
  solved: 'solved',
  tried: 'tried, not solved',
  untouched: 'not tried',
  unknown: '',
};

/**
 * The contest's problems, else the indexes of its cached official totals. The contest page is read only when the
 * problem head reads it too, so the letters never cost a request of their own.
 */
async function letterProblems(problem: ProblemRoute): Promise<readonly { index: string; name: string }[]> {
  const listed = await contestProblems(problem, (await getSettings()).quickLinks);
  if (listed.length) return listed;
  if (problem.kind !== 'contest' && problem.kind !== 'gym') return [];
  const totals = (await peekOfficialTotals({ kind: problem.kind, contestId: problem.contestId }))?.value;
  return Object.keys(totals ?? {})
    .filter((index) => index !== '_n')
    .map((index) => ({ index, name: '' }));
}

export function createZenBar(problem: ProblemRoute): ZenBar {
  const letters = keepUntranslated(
    el('nav', { class: 'oc-zen-bar__letters', 'aria-label': 'Problems in this contest', hidden: true }),
  );
  const timerSlot = el('div', { class: 'oc-zen-bar__timer' });
  const switches = new Map<keyof ZenItems, HTMLInputElement>();
  const contestSwitches = new Map<(typeof CONTEST_ROWS)[number][0], HTMLInputElement>();
  const popover = el(
    'div',
    { class: 'oc oc-popover oc-zen-items', popover: 'auto', role: 'group', 'aria-label': 'What Zen mode shows' },
    [
      el('div', { class: 'oc-zen-items__title' }, 'Show in Zen'),
      ...ZEN_ITEM_ROWS.map(([item, label, hint]) => {
        const input = el('input', { type: 'checkbox', role: 'switch' });
        onUserToggle(input, (checked) => {
          void getSettings().then((settings) => saveSettings({ zenItems: { ...settings.zenItems, [item]: checked } }));
        });
        switches.set(item, input);
        return el('label', { class: 'oc-zen-items__row' }, [
          el('span', { class: 'oc-zen-items__text' }, [
            el('span', {}, label),
            hint ? el('small', { class: 'oc-zen-items__hint' }, hint) : null,
          ]),
          el('span', { class: 'oc-switch' }, input),
        ]);
      }),
      el('div', { class: 'oc-zen-items__title' }, 'During a contest'),
      ...CONTEST_ROWS.map(([setting, label, hint]) => {
        const input = el('input', { type: 'checkbox', role: 'switch' });
        onUserToggle(input, (checked) => void saveSettings({ [setting]: checked }));
        contestSwitches.set(setting, input);
        return el('label', { class: 'oc-zen-items__row' }, [
          el('span', { class: 'oc-zen-items__text' }, [
            el('span', {}, label),
            hint ? el('small', { class: 'oc-zen-items__hint' }, hint) : null,
          ]),
          el('span', { class: 'oc-switch' }, input),
        ]);
      }),
    ],
  );
  const settingsButton = el(
    'button',
    {
      class: 'oc-button oc-button--ghost oc-button--sm oc-button--icon',
      type: 'button',
      title: 'What Zen mode shows',
      'aria-label': 'What Zen mode shows',
      'aria-haspopup': 'true',
      'aria-expanded': 'false',
      onclick: () => {
        if (popover.matches(':popover-open')) {
          popover.hidePopover();
          return;
        }
        const button = settingsButton.getBoundingClientRect();
        popover.style.top = `${Math.round(button.bottom + 8)}px`;
        popover.style.right = `${Math.round(document.documentElement.clientWidth - button.right)}px`;
        void getSettings().then((settings) => {
          for (const [setting, input] of contestSwitches) input.checked = settings[setting];
        });
        popover.showPopover();
      },
    },
    lineIcon(['M4 7h10', 'M18 7h2', 'M4 17h2', 'M10 17h10', 'M16 5v4', 'M8 15v4'], 16),
  );
  const contestLinks =
    problem.kind === 'problemset'
      ? []
      : [
          el(
            'a',
            { class: 'oc-button oc-button--ghost oc-button--sm', href: `${problem.basePath}/standings` },
            'Standings',
          ),
        ];
  const requestLeave = byUser(() => {
    emitPageEvent('oc-zen-request');
  });
  const contestTime = contestTimeLeftLabel(problem);
  const root = el('section', { class: 'oc oc-zen-bar', 'aria-label': 'Zen mode', 'data-oc-shown': 'true' }, [
    letters,
    el('div', { class: 'oc-zen-bar__end' }, [
      contestTime.element,
      timerSlot,
      el('div', { class: 'oc-zen-bar__links' }, [
        el(
          'a',
          { class: 'oc-button oc-button--ghost oc-button--sm', href: `${problem.basePath}/my` },
          'My submissions',
        ),
        ...contestLinks,
      ]),
      el('div', { class: 'oc-zen-bar__actions' }, [
        settingsButton,
        el(
          'button',
          {
            class: 'oc-button oc-button--ghost oc-button--sm oc-zen-bar__exit',
            type: 'button',
            title: 'Leave Zen mode',
            'data-oc-works-alone': 'zen-exit',
            onclick: requestLeave,
          },
          ['Exit Zen', el('kbd', { class: 'oc-kbd oc-zen-key' }, 'Z')],
        ),
      ]),
    ]),
    popover,
  ]);

  // It stands in for the bar's Exit Zen and never moves: the pointer on its way here brings the bar back.
  const leaveButton = el(
    'button',
    {
      class: 'oc oc-button oc-button--sm oc-zen-leave',
      type: 'button',
      title: 'Leave Zen mode',
      'data-oc-works-alone': 'zen-leave',
      onclick: requestLeave,
    },
    [
      lineIcon(['M20.5 12a8.5 8.5 0 1 1-5.6-8']),
      el('span', { class: 'oc-zen-leave__text oc-zen-key' }, [
        'Zen: press',
        el('kbd', { class: 'oc-kbd' }, 'Z'),
        'to leave',
      ]),
      el('span', { class: 'oc-zen-leave__plain' }, 'Leave Zen'),
    ],
  );

  const visibility = barVisibility(true, (visible) => {
    root.setAttribute('data-oc-shown', String(visible));
  });
  popover.addEventListener('toggle', (event) => {
    const open = event.newState === 'open';
    settingsButton.setAttribute('aria-expanded', String(open));
    visibility.hold('popover', open);
  });
  root.addEventListener('focusin', () => {
    visibility.hold('focus', true);
  });
  root.addEventListener('focusout', (event) => {
    if (!root.contains(event.relatedTarget as Node | null)) visibility.hold('focus', false);
  });
  const onFirstInput = (): void => {
    document.removeEventListener('keydown', onFirstInput, true);
    visibility.hold('load', false);
  };
  const onPointerMove = (event: PointerEvent): void => {
    onFirstInput();
    visibility.pointerAt(event.clientY);
  };
  const onLeaveWindow = (): void => {
    visibility.pointerAt(Infinity);
  };

  const column = document.querySelector('.problem-statement');
  const columnWatch = new ResizeObserver(([entry]) => {
    if (entry)
      document.documentElement.style.setProperty('--oc-zen-column-width', `${Math.round(entry.contentRect.width)}px`);
  });

  let toolsWatch: MutationObserver | null = null;
  const takeHeadTools = (): boolean => {
    const toolbar = document.querySelector('.oc-problem-head__tools > .oc-problem-head__toolbar');
    if (toolbar) timerSlot.append(toolbar);
    return !!toolbar;
  };

  void (async () => {
    const handle = currentHandle();
    const [problems, summary] = await Promise.all([letterProblems(problem), handle ? peekUserSummary(handle) : null]);
    const chips = problemLetters(problem, problems, summary?.value.problems ?? null);
    letters.replaceChildren(
      ...chips.map((letter) =>
        el(
          'a',
          {
            class: `oc-zen-letter is-${letter.state}`,
            href: letter.href,
            title: [`${letter.index}${letter.name ? `. ${letter.name}` : ''}`, LETTER_STATE_TEXT[letter.state]]
              .filter(Boolean)
              .join(', '),
            'aria-current': letter.current ? 'page' : null,
          },
          letter.index,
        ),
      ),
    );
    letters.hidden = chips.length === 0;
  })();

  let shown = false;
  return {
    show(items, atLoad = false) {
      for (const [item, input] of switches) input.checked = items[item];
      if (atLoad && !shown) {
        visibility.hold('load', true);
        document.addEventListener('keydown', onFirstInput, true);
      }
      visibility.setHidesWhileReading(items.hideBarWhileReading);
      if (shown) return;
      shown = true;
      document.body.prepend(root);
      document.documentElement.style.setProperty('--oc-zen-bar-height', `${root.offsetHeight}px`);
      if (column) columnWatch.observe(column);
      if (!takeHeadTools()) {
        const tools = document.querySelector('.oc-problem-head__tools');
        if (tools) {
          toolsWatch = new MutationObserver(() => {
            if (takeHeadTools()) toolsWatch?.disconnect();
          });
          toolsWatch.observe(tools, { childList: true });
        }
      }
      document.addEventListener('pointermove', onPointerMove, { passive: true });
      document.documentElement.addEventListener('mouseleave', onLeaveWindow);
      contestTime.start();
      visibility.showAtStart();
    },
    offerLeave() {
      if (!shown || leaveButton.isConnected) return;
      root.after(leaveButton);
      root.setAttribute('data-oc-way-out', '');
    },
    hide() {
      if (!shown) return;
      shown = false;
      onFirstInput();
      contestTime.stop();
      leaveButton.remove();
      root.removeAttribute('data-oc-way-out');
      toolsWatch?.disconnect();
      const toolbar = timerSlot.querySelector('.oc-problem-head__toolbar');
      if (toolbar) document.querySelector('.oc-problem-head__tools')?.prepend(toolbar);
      columnWatch.disconnect();
      document.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('mouseleave', onLeaveWindow);
      if (popover.matches(':popover-open')) popover.hidePopover();
      root.remove();
      document.documentElement.style.removeProperty('--oc-zen-bar-height');
      document.documentElement.style.removeProperty('--oc-zen-column-width');
    },
  };
}
