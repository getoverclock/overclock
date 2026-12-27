/** The head of My practice: the title, one sentence about the week, the strip of the last 4 weeks and Reload. */
import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { timeAgo } from '@/core/format/time';
import type { PracticeLog, StripDay } from '@/platforms/codeforces/practice/practice-log';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { CLOSE_ICON } from '@/platforms/codeforces/ui/side-sheet';

import { addDays, mondayOf, weekdayLabel, weekSentence } from './labels';

const RELOAD_ICON = ['M20 11a8 8 0 1 0-2.3 6.3', 'M20 4v7h-7'];
const STRIP_DAYS = 28;
/** With fewer active days the strip would mostly say what the user did not do. */
const STRIP_MIN_ACTIVE = 8;

export interface HeadActions {
  /** `full` reads the whole history again. */
  readonly reload: (full: boolean) => void;
  readonly close: () => void;
  readonly openKeys: () => readonly string[];
  readonly showDay: (day: string) => void;
}

/** The 28 days that end today, from a log that may have been stored on an earlier day. */
export function alignedStrip(strip: PracticeLog['strip'], today: string): StripDay[] {
  const known = new Map(strip.map((day) => [day.day, day]));
  return Array.from({ length: STRIP_DAYS }, (_, i) => {
    const day = addDays(today, i + 1 - STRIP_DAYS);
    return known.get(day) ?? { day, active: false, run: false };
  });
}

/** The active days are one tab stop; the arrow keys move between them. */
function stepDay(event: KeyboardEvent): void {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  const days = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('button')];
  const at = days.indexOf(document.activeElement as HTMLElement);
  const target = step && at >= 0 ? days[at + step] : undefined;
  if (!target) return;
  event.preventDefault();
  for (const day of days) day.tabIndex = day === target ? 0 : -1;
  target.focus();
}

function stripOf(days: readonly StripDay[], today: string, showDay: (day: string) => void): HTMLElement {
  const newest = days.findLast((day) => day.active)?.day;
  return el(
    'div',
    {
      class: 'oc-practice__strip',
      role: 'group',
      'aria-label': 'Days with practice in the last 4 weeks',
      onkeydown: stepDay,
    },
    days.map(({ day, active: isActive, run }) => {
      const words = `${weekdayLabel(day, today)}${run ? ', with a contest' : ''}`;
      return el(isActive ? 'button' : 'span', {
        ...(isActive && {
          type: 'button',
          tabindex: day === newest ? 0 : -1,
          'aria-label': words,
          onclick: () => {
            showDay(day);
          },
        }),
        'data-day': day,
        'data-tip': words,
        'data-active': isActive || null,
        'data-run': run || null,
        'data-monday': mondayOf(day) === day || null,
        'data-today': day === today || null,
      });
    }),
  );
}

export interface Head {
  readonly element: HTMLElement;
  /** The bar with the title and Close, for a view that covers the whole window. */
  readonly windowBar: HTMLElement;
  readonly title: HTMLElement;
  draw(log: PracticeLog | null, today: string, withStrip: boolean): void;
  setLoadedAt(loadedAt: number | null): void;
  setReloading(on: boolean): void;
  setCoversWindow(on: boolean): void;
}

export function createHead(actions: HeadActions): Head {
  const title = el('h1', { class: 'oc-practice__h1', tabindex: -1 }, 'My practice');
  const sentence = el('p', { class: 'oc-practice__sentence' });
  const text = el('div', { class: 'oc-practice__head-text' }, [title, sentence]);
  const strip = el('div', { class: 'oc-practice__weeks' });
  let loadedAt: number | null = null;
  const reload = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
      'aria-label': 'Reload from Codeforces',
      onclick: byUser((event) => {
        actions.reload(event.shiftKey);
      }),
    },
    lineIcon(RELOAD_ICON, 16),
  );
  const tellAge = (): void => {
    reload.dataset.tip = `${loadedAt ? `Updated ${timeAgo(loadedAt)}. ` : ''}Reload from Codeforces. Hold Shift to read your whole history again.`;
  };
  tellAge();
  // The age is told when it is asked for, so nothing has to keep it current.
  reload.addEventListener('pointerover', tellAge);
  reload.addEventListener('focusin', tellAge);
  const closeButton = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
      'aria-label': 'Close',
      'data-oc-works-alone': 'close-practice',
      onclick: actions.close,
    },
    lineIcon(CLOSE_ICON, 16),
  );
  const tellKeys = (): void => {
    const keys = actions.openKeys().join(' then ');
    closeButton.dataset.tip = keys ? `Close. Press ${keys} to open My practice again` : 'Close';
  };
  tellKeys();
  // The setting that turns the keys off can change while the view is open.
  closeButton.addEventListener('pointerover', tellKeys);
  closeButton.addEventListener('focusin', tellKeys);
  const close = el('span', { class: 'oc-practice__window-close' }, [
    el('kbd', { class: 'oc-kbd', 'aria-hidden': 'true' }, 'Esc'),
    closeButton,
  ]);
  const windowBar = el('div', { class: 'oc-practice__window-bar' });
  windowBar.hidden = true;
  const buttons = el('div', { class: 'oc-practice__head-buttons' }, [reload, close]);
  let drawnStrip: string | null = null;
  const bone = (className: string): HTMLElement =>
    el('span', { class: `oc-skeleton ${className}`, 'aria-hidden': 'true' });

  return {
    element: el('header', { class: 'oc-practice__head' }, [
      text,
      el('div', { class: 'oc-practice__head-tools' }, [strip, buttons]),
    ]),
    windowBar,
    title,
    draw(log, today, withStrip) {
      if (!log) {
        sentence.replaceChildren(bone('oc-practice__sentence-bone'));
        strip.replaceChildren(...(withStrip ? [bone('oc-practice__weeks-bone')] : []));
        return;
      }
      const words = weekSentence(log, today);
      if (sentence.textContent !== words || !words) sentence.textContent = words;
      const days = alignedStrip(log.strip, today);
      const isShown = withStrip && days.filter((day) => day.active).length >= STRIP_MIN_ACTIVE;
      const signature = isShown ? JSON.stringify(days) : '';
      if (signature === drawnStrip) return;
      drawnStrip = signature;
      strip.replaceChildren(
        ...(isShown
          ? [
              el('span', { class: 'oc-practice__weeks-label', 'aria-hidden': 'true' }, 'Last 4 weeks'),
              stripOf(days, today, actions.showDay),
            ]
          : []),
      );
    },
    setLoadedAt(at) {
      loadedAt = at;
      tellAge();
    },
    setReloading(on) {
      reload.classList.toggle('is-loading', on);
      reload.toggleAttribute('disabled', on);
    },
    setCoversWindow(on) {
      if (windowBar.hidden === !on) return;
      windowBar.hidden = !on;
      if (on) windowBar.replaceChildren(title, close);
      else {
        text.prepend(title);
        buttons.append(close);
      }
    },
  };
}
