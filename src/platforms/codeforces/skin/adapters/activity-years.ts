import { el } from '@/core/dom/create-element';
import { levelsBetween, rangeOfYear, readActivityDays } from '@/platforms/codeforces/activity-days';

import type { SkinAdapter } from './adapter';

const FIRST_ENTRY = 'Last 12 months';

const undo = new WeakMap<HTMLElement, () => void>();

/** Rows with a bar need Chrome's customizable select; an older browser shows the text of an option only. */
const drawsRows = (): boolean => CSS.supports('appearance', 'base-select');

/** The active days of an entry and the share of its days so far that they are. */
function activityOf(year: string, days: ReadonlyMap<string, number>, today: Date): { active: number; percent: number } {
  const [from, to] = rangeOfYear(year, today);
  const levels = levelsBetween(days, from, to < today ? to : today);
  const active = levels.filter(Boolean).length;
  return { active, percent: levels.length ? (active / levels.length) * 100 : 0 };
}

const daysText = (active: number): string => `${active.toLocaleString('en-US')} ${active === 1 ? 'day' : 'days'}`;

/** The days in the script after the activity. Our own sections can stand between the two by now. */
function daysAfter(frame: Element | null): Map<string, number> {
  for (let next = frame?.nextElementSibling; next; next = next.nextElementSibling) {
    const days = next.matches('script') ? readActivityDays(next.textContent) : null;
    if (days?.size) return days;
  }
  return new Map();
}

/** Gives every entry of the list its bar and its number of days. Runs at the first use, so a visit pays nothing. */
function fill(select: HTMLSelectElement): void {
  const days = daysAfter(select.closest('._UserActivityFrame_frame'));
  const today = new Date();
  for (const option of select.options) {
    const { active, percent } = activityOf(option.value, days, today);
    const name = option.text;
    option.setAttribute('aria-label', `${name}, ${daysText(active)}`);
    const row = el('span', { class: 'oc-activity-year', 'data-days': daysText(active) }, [
      el('span', { class: 'oc-activity-year-name' }, name),
      active
        ? el('span', { class: 'oc-activity-year-bar', style: { '--oc-activity-share': `${percent.toFixed(1)}%` } })
        : null,
    ]);
    option.replaceChildren(row);
  }
}

/** For a browser that lists plain text: "2021, 142 days" while the list is in use, and only "2021" at rest. */
function namesWhileInUse(select: HTMLSelectElement, signal: AbortSignal): void {
  const show = (): void => {
    if (select.style.width) return;
    select.style.width = `${String(select.getBoundingClientRect().width)}px`;
    for (const option of select.options) option.setAttribute('label', option.getAttribute('aria-label') ?? '');
  };
  const hide = (): void => {
    select.style.removeProperty('width');
    for (const option of select.options) option.removeAttribute('label');
  };
  select.addEventListener('pointerdown', show, { signal });
  select.addEventListener('focusin', show, { signal });
  select.addEventListener('change', hide, { signal });
  select.addEventListener('focusout', hide, { signal });
  signal.addEventListener('abort', hide);
}

/** The year list of the activity: "Last 12 months" first, and in each row a bar and the number of active days. */
export const activityYears: SkinAdapter = {
  name: 'activity-years',
  selector: "._UserActivityFrame_frame select[name='yearSelect']",
  reason: 'The first entry says "Choose year" while the last 12 months are shown, and an option holds only its year.',
  looks: 'skinned',
  when: 'parsed',
  adapt(select) {
    if (!(select instanceof HTMLSelectElement) || undo.has(select)) return;
    const names = [...select.options].map((option) => option.textContent);
    const listeners = new AbortController();
    const { signal } = listeners;
    const first = select.options[0];
    if (first?.value === '') first.textContent = FIRST_ENTRY;
    let filled = false;
    const start = (): void => {
      if (filled) return;
      filled = true;
      fill(select);
    };
    select.addEventListener('pointerdown', start, { signal });
    select.addEventListener('focusin', start, { signal });
    if (!drawsRows()) namesWhileInUse(select, signal);
    undo.set(select, () => {
      listeners.abort();
      for (const [index, option] of [...select.options].entries()) {
        option.removeAttribute('aria-label');
        option.textContent = names[index] ?? '';
      }
    });
  },
  revert(select) {
    undo.get(select)?.();
    undo.delete(select);
  },
};
