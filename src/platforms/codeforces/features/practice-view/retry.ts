/** "Retry on" a day: the small menu on a problem left open. */
import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { attachBarMenu } from '@/platforms/codeforces/ui/bar-menu';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import { addDays, dayWords, mondayOf, weekdayLabel } from './labels';

const CALENDAR_ICON = [
  'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  'M4 10h16',
  'M8 3v4',
  'M16 3v4',
];

export interface RetryContext {
  readonly today: string;
  /** The day the user plans to retry a problem on, when it is still to come or not long gone. */
  readonly retryOf: (key: string) => string | null;
  readonly setRetry: (key: string, day: string | null) => void;
}

/** The days on offer, each once: tomorrow, the next Saturday after it, and a week from now. */
export function retryDays(today: string): readonly (readonly [label: string, day: string])[] {
  const tomorrow = addDays(today, 1);
  const saturday = addDays(mondayOf(tomorrow), 5);
  const nextSaturday = saturday > tomorrow ? saturday : addDays(mondayOf(tomorrow), 12);
  const inAWeek = addDays(today, 7);
  return [
    ['Tomorrow', tomorrow] as const,
    ...(nextSaturday < inAWeek ? [['Saturday', nextSaturday] as const] : []),
    ['In a week', inAWeek] as const,
  ];
}

export function retryControl(key: string, { today, retryOf, setRetry }: RetryContext): HTMLElement {
  const planned = retryOf(key);
  const tip = planned ? `Retry ${dayWords(planned, today)}. Change the day` : 'Retry on a day';
  const trigger = el(
    'button',
    {
      type: 'button',
      class: 'oc-practice__retry',
      'data-planned': planned ? '' : null,
      'data-tip': tip,
      'aria-label': `${tip}: ${key}`,
      'data-focus': 'retry',
    },
    lineIcon(CALENDAR_ICON, 14),
  );
  const box = el('span', { class: 'oc-practice__retry-box' }, trigger);
  const row = (label: string, hint: string, day: string | null, close: () => void): HTMLElement =>
    el(
      'button',
      {
        type: 'button',
        role: 'menuitem',
        class: 'oc-barmenu__item',
        onclick: byUser(() => {
          close();
          setRetry(key, day);
        }),
      },
      [label, hint && el('span', { class: 'oc-practice__retry-day' }, hint)],
    );
  const menu = attachBarMenu(
    trigger,
    (close) => [
      ...retryDays(today).map(([label, day]) => row(label, weekdayLabel(day, today), day, close)),
      ...(planned ? [row('Do not plan', '', null, close)] : []),
    ],
    'end',
  );
  menu.classList.add('oc-practice__retry-menu');
  menu.setAttribute('aria-label', `Retry ${key}`);
  return box;
}
