import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { type UsageAnswer, usageAnswers } from '@/platforms/codeforces/settings-ui/usage-parts';
import { usageView } from '@/platforms/codeforces/settings-ui/usage-view';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { CLOSE_ICON, openSideSheet } from '@/platforms/codeforces/ui/side-sheet';
import { dismissToast, toastStack } from '@/platforms/codeforces/ui/toast-stack';

import { followCardKeys } from './card-keys';

export interface UsageCardOptions {
  readonly title: string;
  readonly text: readonly HTMLElement[];
  readonly linkLabel: string;
  /** Makes the linked view show the report as it would be after a yes by this person. */
  readonly previewHandle?: string;
  /** For a card with more to read. */
  readonly wide?: boolean;
  /** The two answers, drawn alike: neither may look like the expected one. */
  readonly answers: readonly [UsageAnswer, UsageAnswer];
  /** Runs before the linked view opens: who opens it has seen the card. */
  readonly onRead: () => Promise<void>;
  /** Draws a close button that leaves the question open. Escape does the same. */
  readonly onClose?: () => void;
}

async function openUsageSheet(previewHandle?: string): Promise<void> {
  openSideSheet({
    title: 'What Overclock sends',
    body: el('div', { class: 'oc-sheet__body' }, await usageView(previewHandle ? { previewHandle } : {})),
  });
}

/** Shows a card in the toast corner that waits for an answer. Returns a function that removes it. */
export function showUsageCard(options: UsageCardOptions): () => void {
  const { title, text, linkLabel, previewHandle, wide, answers, onRead, onClose } = options;
  const close = (): void => {
    if (card.hidden) return;
    stopKeys();
    dismissToast(card);
  };
  const closeWithoutAnswer = onClose
    ? (): void => {
        close();
        onClose();
      }
    : undefined;
  const answered = ({ label, choose }: UsageAnswer): UsageAnswer => ({
    label,
    choose: () => {
      close();
      choose();
    },
  });
  // Only the body scrolls in a short window: the title, the close button and both answers stay in view.
  const body = el('div', { class: 'oc-usage-card__body', tabindex: '-1' }, [
    ...text,
    el(
      'button',
      {
        type: 'button',
        class: 'oc-usage-link',
        onclick: byUser(() => {
          void onRead().then(() => openUsageSheet(previewHandle));
        }),
      },
      linkLabel,
    ),
  ]);
  const card = el(
    'section',
    {
      class: `oc oc-toast oc-usage-card${wide ? ' oc-usage-card--wide' : ''}`,
      role: 'region',
      'aria-labelledby': 'oc-usage-card-title',
      'aria-live': 'polite',
    },
    [
      el('div', { class: 'oc-usage-card__head' }, [
        el('h2', { class: 'oc-usage-card__title', id: 'oc-usage-card-title' }, title),
        closeWithoutAnswer
          ? el(
              'button',
              {
                type: 'button',
                class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
                title: 'Close without an answer (Esc)',
                'aria-label': 'Close without an answer',
                onclick: byUser(closeWithoutAnswer),
              },
              lineIcon(CLOSE_ICON, 16),
            )
          : null,
      ]),
      body,
      usageAnswers([answered(answers[0]), answered(answers[1])], wide),
    ],
  );
  toastStack().append(card);
  const stopKeys = followCardKeys(card, body, closeWithoutAnswer);
  return close;
}
