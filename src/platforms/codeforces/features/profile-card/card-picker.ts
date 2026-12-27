import { el, svg } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { onPageEvent } from '@/platforms/codeforces/page-events';
import {
  CARD_THUMB_ATTRIBUTE,
  CUSTOMIZE_POPOVER_ID,
  OPEN_CARD_STYLE_EVENT,
} from '@/platforms/codeforces/profile-contract';
import type { CardVariantId } from '@/platforms/codeforces/profile-layout';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { PROFILE_SHEET_CLASS, stylePicker } from '@/platforms/codeforces/ui/profile-sheet';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { buttonLabel } from './follow-button';
import { CARD_TABLE, type CardVariant } from './variants';

const LAYOUT_ICON = ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M3 9h18', 'M9 21V9'];

/** A static drawing of a card's layout. */
function drawing({ thumb }: CardVariant): SVGSVGElement {
  return svg(
    'svg',
    { class: 'oc-card-thumb', viewBox: '0 0 96 56', 'aria-hidden': 'true' },
    thumb.map(([kind, x, y, width, height]) =>
      svg('rect', { class: `oc-card-thumb-${kind}`, x, y, width, height, rx: Math.min(3, width / 2, height / 2) }),
    ),
  );
}

export interface CardPickerOptions {
  /** The card is the signed-in user's own. */
  readonly isOwn: boolean;
  /** The card on the page now. */
  readonly current: () => CardVariantId;
  /** Shows and saves a card. */
  readonly pick: (variant: CardVariantId) => void;
  /** Brings back Codeforces' own box. */
  readonly restoreOriginal: () => void;
}

/** The button on the user's own card that opens Customize profile, the panel's sheet that also holds the card styles. */
function customizeButton(): HTMLButtonElement {
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-pc-btn oc-pc-style',
      title: 'Customize profile: order, sections and styles',
      'aria-label': 'Customize profile',
      'aria-haspopup': 'dialog',
      popovertarget: CUSTOMIZE_POPOVER_ID,
      // The browser opens the sheet. Without one, as with the panel switched off, the click goes on to the card styles.
      onclick: (event) => {
        if (document.querySelector(`#${CUSTOMIZE_POPOVER_ID}`)) event.stopImmediatePropagation();
      },
    },
    [lineIcon(LAYOUT_ICON, 16), buttonLabel('Customize')],
  );
}

function cardStyleButton(): HTMLButtonElement {
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-pc-icon-btn oc-pc-style',
      title: 'Card style',
      'aria-label': 'Card style',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
    },
    lineIcon(LAYOUT_ICON, 16),
  );
}

/**
 * The picker of the profile card, which opens from its button on the card and from Customize profile. Returns the
 * button; on the user's own card it opens Customize profile instead.
 */
export function cardPicker({ isOwn, current, pick, restoreOriginal }: CardPickerOptions): HTMLButtonElement {
  const button = isOwn ? customizeButton() : cardStyleButton();
  const picker = stylePicker<CardVariantId>({
    id: 'oc-card-style',
    title: 'Profile card',
    styles: CARD_TABLE.map((variant) => ({ id: variant.id, label: variant.label, preview: () => drawing(variant) })),
    defaultStyle: DEFAULT_SETTINGS.profileCardVariant,
    button,
    subject: () => document.querySelector('#oc-profile-hero'),
    side: 'below',
    current,
    pick,
    extra: (close) =>
      el(
        'button',
        {
          type: 'button',
          class: `oc-button oc-button--ghost oc-button--sm ${PROFILE_SHEET_CLASS}__action oc-card-style-original`,
          onclick: byUser(() => {
            close();
            restoreOriginal();
          }),
        },
        'Original Codeforces box',
      ),
  });
  onPageEvent(OPEN_CARD_STYLE_EVENT, ({ anchor }) => {
    if (document.documentElement.hasAttribute('data-oc-ds')) picker.openFrom(anchor);
  });
  // `toggle` does not bubble, and the panel makes the Customize sheet after this runs.
  document.addEventListener(
    'toggle',
    (event) => {
      const popover = event.target;
      if (!(popover instanceof HTMLElement) || popover.id !== CUSTOMIZE_POPOVER_ID) return;
      if (event.newState !== 'open') return;
      for (const holder of popover.querySelectorAll(`[${CARD_THUMB_ATTRIBUTE}]`)) {
        const variant = CARD_TABLE.find(({ id }) => id === holder.getAttribute(CARD_THUMB_ATTRIBUTE));
        if (variant && !holder.firstChild) holder.append(drawing(variant));
      }
    },
    true,
  );
  return button;
}
