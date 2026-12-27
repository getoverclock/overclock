import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';

export interface UsageAnswer {
  readonly label: string;
  readonly choose: () => void;
}

/** A paragraph about usage data. */
export const usageText = (text: string): HTMLElement => el('p', { class: 'oc-usage-text' }, text);

/** The two answers to a question about usage data, of one size and style: neither may look like the expected one. */
export const usageAnswers = (answers: readonly [UsageAnswer, UsageAnswer], long = false): HTMLElement =>
  el(
    'div',
    { class: `oc-usage-answers${long ? ' oc-usage-answers--long' : ''}` },
    answers.map(({ label, choose }) =>
      el('button', { type: 'button', class: 'oc-button oc-button--sm', onclick: byUser(choose) }, label),
    ),
  );
