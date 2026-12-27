import { el } from '@/core/dom/create-element';
import { onPageEvent } from '@/platforms/codeforces/page-events';
import {
  ACTIVITY_THUMB_ATTRIBUTE,
  CUSTOMIZE_POPOVER_ID,
  OPEN_ACTIVITY_STYLE_EVENT,
} from '@/platforms/codeforces/profile-contract';
import {
  ACTIVITY_COLOR_LABELS,
  ACTIVITY_COLORS,
  ACTIVITY_LOOK_LABELS,
  ACTIVITY_LOOKS,
  type ActivityColorId,
  type ActivityLookId,
  type ActivityStyle,
} from '@/platforms/codeforces/profile-layout';
import { attachHoverTooltip } from '@/platforms/codeforces/ui/hover-tooltip';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { groupPicker, styleGroup } from '@/platforms/codeforces/ui/profile-sheet';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import { ACTIVITY_LOOK_TABLE } from './looks';

const CHEVRON_ICON = ['M6 9l6 6 6-6'];

export interface ActivityPickerOptions {
  readonly current: () => ActivityStyle;
  /** Shows and saves a look or a colour. */
  readonly pick: (change: Partial<ActivityStyle>) => void;
  /** Gives an element the chosen colour, now and after every change. */
  readonly tint: (node: HTMLElement) => void;
  /** The drawing on the page, which the panel leaves in sight. */
  readonly subject: () => Element;
}

export interface ActivityPicker {
  readonly button: HTMLButtonElement;
  refresh(): void;
}

/** The options in the first row of the group. */
const besideFirst = (options: readonly HTMLElement[]): number =>
  options.filter(({ offsetTop }) => offsetTop === options[0]?.offsetTop).length;

/** The four levels of a colour. */
const swatch = (colour: ActivityColorId): HTMLElement =>
  el(
    'span',
    { class: 'oc-activity-swatch', 'data-oc-activity-colour': colour },
    [1, 2, 3, 4].map((level) => el('i', { 'data-level': String(level) })),
  );

/** The button beside the year list with its panel: the looks as small live drawings, then the colours. */
export function activityPicker({ current, pick, tint, subject }: ActivityPickerOptions): ActivityPicker {
  const mark = el('span', { class: 'oc-activity-button-mark' });
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc oc-activity-button',
      title: 'Activity look',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
    },
    [mark, lineIcon(CHEVRON_ICON, 12)],
  );
  let drawn: ActivityLookId | null = null;
  const drawMark = (): void => {
    const { look } = current();
    if (look === drawn) return;
    drawn = look;
    mark.replaceChildren(ACTIVITY_LOOK_TABLE[look].mark());
    button.setAttribute('aria-label', `Activity look: ${ACTIVITY_LOOK_LABELS[look]}`);
  };
  const looks = styleGroup<ActivityLookId>({
    label: 'Look',
    styles: ACTIVITY_LOOKS.map((id) => ({
      id,
      label: ACTIVITY_LOOK_LABELS[id],
      preview: () => ACTIVITY_LOOK_TABLE[id].preview(),
    })),
    defaultStyle: DEFAULT_SETTINGS.activityLook,
    current: () => current().look,
    pick: (look) => {
      if (look !== current().look) pick({ look });
    },
    columns: besideFirst,
  });
  const colours = styleGroup<ActivityColorId>({
    label: 'Colour',
    styles: ACTIVITY_COLORS.map((id) => ({ id, label: ACTIVITY_COLOR_LABELS[id], preview: () => swatch(id) })),
    defaultStyle: DEFAULT_SETTINGS.activityColour,
    current: () => current().colour,
    pick: (colour) => {
      if (colour !== current().colour) pick({ colour });
    },
    kind: 'swatch',
    columns: besideFirst,
  });
  const picker = groupPicker({
    id: 'oc-activity-style',
    title: 'Activity look',
    button,
    subject,
    side: 'above',
    groups: [looks, colours],
    onBuild: (sheet) => {
      tint(sheet);
      const { ocActivityRank } = sheet.dataset;
      for (const node of sheet.querySelectorAll<HTMLElement>('.oc-activity-swatch'))
        node.dataset.ocActivityRank = ocActivityRank;
      attachHoverTooltip(sheet);
    },
    staysOnPick: true,
  });
  onPageEvent(OPEN_ACTIVITY_STYLE_EVENT, ({ anchor }) => {
    if (document.documentElement.hasAttribute('data-oc-ds')) picker.openFrom(anchor);
  });
  // `toggle` does not bubble, and the panel makes the Customize sheet after this runs.
  document.addEventListener(
    'toggle',
    (event) => {
      const popover = event.target;
      if (!(popover instanceof HTMLElement) || popover.id !== CUSTOMIZE_POPOVER_ID || event.newState !== 'open') return;
      for (const holder of popover.querySelectorAll<HTMLElement>(`[${ACTIVITY_THUMB_ATTRIBUTE}]`)) {
        const id = ACTIVITY_LOOKS.find((look) => look === holder.getAttribute(ACTIVITY_THUMB_ATTRIBUTE));
        if (!id || holder.firstChild) continue;
        holder.append(ACTIVITY_LOOK_TABLE[id].preview());
        tint(holder);
      }
    },
    true,
  );
  drawMark();
  return {
    button,
    refresh() {
      drawMark();
      picker.refresh();
    },
  };
}
