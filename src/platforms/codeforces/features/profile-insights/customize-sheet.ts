import { el } from '@/core/dom/create-element';
import { byUser, onUserToggle } from '@/core/dom/user-gesture';
import { emitPageEvent } from '@/platforms/codeforces/page-events';
import {
  ACTIVITY_THUMB_ATTRIBUTE,
  CARD_THUMB_ATTRIBUTE,
  CUSTOMIZE_POPOVER_ID,
  OPEN_ACTIVITY_STYLE_EVENT,
  OPEN_CARD_STYLE_EVENT,
} from '@/platforms/codeforces/profile-contract';
import { ACTIVITY_LOOK_LABELS, CARD_VARIANT_LABELS } from '@/platforms/codeforces/profile-layout';
import {
  isMovableSection,
  isProfileSectionOn,
  movableSections,
  moveSection,
  orderedSections,
  PROFILE_SECTIONS,
  type ProfileSection,
  type ProfileSectionId,
  profileSectionLabel,
  profileSectionsFor,
  type ProfileView,
  type SectionChoices,
  switchSection,
} from '@/platforms/codeforces/profile-sections';
import { PROFILE_SHEET_CLASS, SHEET_EDGE_PX, sheetLeft, sheetParts } from '@/platforms/codeforces/ui/profile-sheet';
import { dragRows, slideRows } from '@/platforms/codeforces/ui/row-drag';
import type { Settings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import { gripIcon, lockIcon, openIcon } from './icons';
import type { ProfilePanel } from './panel-state';

/** The space between the sheet and its button. */
const BUTTON_GAP_PX = 4;

export interface CustomizeSheet {
  readonly element: HTMLElement;
  /** Draws the saved choices again after they changed elsewhere. Does nothing before the first open. */
  refresh(): void;
}

interface SectionRow {
  readonly node: HTMLElement;
  readonly handle: HTMLButtonElement;
  readonly input: HTMLInputElement;
  readonly note: HTMLElement;
}

interface LookRow<Id extends string> {
  readonly node: HTMLButtonElement;
  show(id: Id): void;
}

/**
 * A row that shows the saved card or activity look and opens its picker. It holds a preview of every style, which the feature
 * that owns the picker fills as the sheet opens, so a later choice shows at once.
 */
function lookRow<Id extends string>(
  label: string,
  thumb: string,
  names: Readonly<Record<Id, string>>,
  open: (row: HTMLButtonElement) => void,
): LookRow<Id> {
  const value = el('span', { class: 'oc-arrange-look__value' });
  const previews = Object.keys(names).map((id) => el('span', { [thumb]: id }));
  const node = el(
    'button',
    {
      type: 'button',
      class: 'oc-arrange-look',
      'aria-haspopup': 'dialog',
      onclick: () => {
        open(node);
      },
    },
    [
      el('span', { class: 'oc-arrange-look__preview' }, previews),
      el('span', { class: 'oc-arrange-look__text' }, [
        el('span', { class: 'oc-arrange-look__label' }, label),
        ' ',
        value,
      ]),
      openIcon(),
    ],
  );
  return {
    node,
    show: (id) => {
      value.textContent = names[id];
      for (const preview of previews) preview.hidden = preview.getAttribute(thumb) !== id;
    },
  };
}

const groupLabel = (text: string): HTMLElement => el('li', { class: 'oc-arrange-group', role: 'presentation' }, text);

/** Puts `nodes` into `list` in this order without moving the row that has the focus, because a move would drop it. */
function placeRows(list: HTMLElement, nodes: readonly HTMLElement[]): void {
  const focused = nodes.find((node) => node.contains(document.activeElement));
  if (!focused) {
    list.replaceChildren(...nodes);
    return;
  }
  for (const child of [...list.children]) if (!nodes.some((node) => node === child)) child.remove();
  const at = nodes.indexOf(focused);
  for (const node of nodes.slice(0, at)) focused.before(node);
  for (const node of nodes.slice(at + 1)) list.append(node);
}

/**
 * The control that opened the sheet, which gets the focus back. The row of a menu is hidden by then, so the button of
 * its menu stands for it. Null when the sheet came back from a picker.
 */
function openerNow(sheet: HTMLElement): HTMLElement | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body || sheet.contains(active)) return null;
  if (active.closest('[popover]')) return null;
  const menu = active.closest('[role="menu"]');
  if (!menu) return active;
  // The menu can sit in a popup of its own, so the closest box around it that holds the button counts.
  for (let box = menu.parentElement; box; box = box.parentElement) {
    const button = box.querySelector<HTMLElement>('[aria-haspopup="menu"]');
    if (button) return button;
  }
  return null;
}

/**
 * Customize profile: the rows that open the pickers of the card and the activity, then every section with a
 * handle to move it and a switch. Every change shows on the page at once and is saved. The rows are built on the
 * first open and stay, so a picker can return the focus to the row that opened it.
 */
export function customizeSheet(panel: ProfilePanel, viewOf: () => ProfileView): CustomizeSheet {
  const rows = new Map<string, SectionRow>();
  /** The row the arrow keys move, with the order to go back to on Escape. */
  let lifted: { readonly id: string; readonly before: readonly string[] } | null = null;
  let scrollKept = 0;
  let opener: HTMLElement | null = null;
  /** True from the press on a look row until the sheet is back or its picker closed. */
  let visiting = false;
  /** The choices from before a reset, for Undo. */
  let beforeReset: SectionChoices | null = null;

  const spoken = el('span', { class: 'oc-arrange-spoken', role: 'status', 'aria-live': 'polite' });
  const status = el('span', { class: 'oc-arrange-status', 'aria-hidden': 'true' });
  /** Announces `text` and shows it in the foot, or a shorter `shown` where the sentence has no room. */
  const say = (text: string, shown = text): void => {
    spoken.textContent = text;
    status.textContent = shown;
  };
  const list = el('ul', { class: 'oc-arrange-list', 'aria-label': 'Profile sections' });
  const onPageLabel = groupLabel('On every profile, in this order');
  const offLabel = groupLabel('Off');
  const classicNote = el('li', { class: 'oc-arrange-classic' }, "Codeforces' own blocks stay above these.");
  const nothingOn = el('li', { class: 'oc-arrange-empty' }, 'Nothing on the page. Turn a section on below.');
  const card = lookRow('Profile card', CARD_THUMB_ATTRIBUTE, CARD_VARIANT_LABELS, (anchor) => {
    visitPicker(OPEN_CARD_STYLE_EVENT, anchor);
  });
  const activity = lookRow('Activity', ACTIVITY_THUMB_ATTRIBUTE, ACTIVITY_LOOK_LABELS, (anchor) => {
    visitPicker(OPEN_ACTIVITY_STYLE_EVENT, anchor);
  });
  const looks = el('div', { class: 'oc-arrange-looks' }, [card.node, activity.node]);
  const howToMove = el(
    'p',
    { class: 'oc-arrange-hint' },
    'Drag a row by its dots to move it, or press Space on the dots and use the arrow keys.',
  );
  const body = el('div', null, [looks, howToMove, list]);
  const sheet = el('div', {
    class: `oc-popover ${PROFILE_SHEET_CLASS} oc-pi-customize`,
    id: CUSTOMIZE_POPOVER_ID,
    popover: 'auto',
    role: 'dialog',
    'aria-label': 'Customize profile',
    tabindex: -1,
  });

  const labelOf = (id: string): string => {
    const section = profileSectionsFor(viewOf()).find((candidate) => candidate.id === id);
    return section ? profileSectionLabel(section, panel.viewingSelf) : '';
  };
  const isOn = (id: string): boolean => isProfileSectionOn(panel.settings, id as ProfileSectionId);
  const movableIds = (): string[] => movableSections(viewOf(), panel.settings).map(({ id }) => id);
  /** The place of `id` as the list shows it: the fixed card counts as the first. */
  const positionOf = (id: string): string => {
    const ids = movableIds();
    const fixed = viewOf().skinned ? 1 : 0;
    return `position ${ids.indexOf(id) + 1 + fixed} of ${ids.length + fixed}`;
  };
  const sayPosition = (id: string): void => {
    say(`${labelOf(id)}, ${positionOf(id)}.`);
  };

  const change = (patch: Partial<Settings>, settle?: () => void): void => {
    const scrolled = body.scrollTop;
    slideRows(list, () => {
      settle?.();
      void panel.save(patch);
      refresh();
      body.scrollTop = scrolled;
    });
  };

  /** Draws section `id`, with the rows that move with it, above the others. */
  const markLifted = (id: string | null): void => {
    const block = blocks().find(([first]) => first?.dataset.id === id) ?? [];
    for (const [other, { node, handle }] of rows) {
      node.toggleAttribute('data-lifted', block.includes(node));
      handle.setAttribute('aria-pressed', String(other === id));
    }
  };

  const setLifted = (id: string | null): void => {
    lifted = id === null ? null : { id, before: panel.settings.profileSectionOrder };
    markLifted(id);
  };

  const move = (id: string, by: number): void => {
    const to = movableIds().indexOf(id) + by;
    if (to >= 0 && to < movableIds().length) {
      change(moveSection(viewOf(), panel.settings, id, to));
      rows.get(id)?.node.scrollIntoView({ block: 'nearest' });
    }
    sayPosition(id);
  };

  const toggleLift = (id: string): void => {
    if (lifted?.id === id) {
      setLifted(null);
      say(`${labelOf(id)} dropped.`);
      return;
    }
    setLifted(id);
    say(
      `${labelOf(id)} lifted. Use the arrow keys to move, Space to drop, Escape to cancel.`,
      'Arrows move, Space drops, Escape cancels.',
    );
  };

  const switchRow = (id: string, on: boolean): void => {
    change(switchSection(panel.settings, id, on));
    const shown = movableIds().at(-1) === id ? 'shown, last on the page' : 'shown';
    say(`${labelOf(id)} ${on ? shown : 'off'}.`);
  };

  const buildRow = (section: ProfileSection): SectionRow => {
    const { id } = section;
    const label = profileSectionLabel(section, panel.viewingSelf);
    const handle = el(
      'button',
      {
        type: 'button',
        class: 'oc-arrange-handle',
        'aria-pressed': 'false',
        // The browser turns Space, Enter and a screen reader's press into a click without a pointer (`detail` 0).
        onclick: byUser((event) => {
          if (event.detail === 0) toggleLift(id);
        }),
        onblur: () => {
          if (lifted?.id === id) setLifted(null);
        },
      },
      gripIcon(),
    );
    const input = el('input', { type: 'checkbox', role: 'switch', 'aria-label': `Show ${label}` });
    onUserToggle(input, (on) => {
      switchRow(id, on);
    });
    const note = el('span', { class: 'oc-arrange-row__note' });
    const node = el('li', { class: 'oc-arrange-row', 'data-id': id }, [
      id === 'poster' ? el('span', { class: 'oc-arrange-lock' }, lockIcon()) : handle,
      el('span', { class: 'oc-arrange-row__text' }, [el('span', { class: 'oc-arrange-row__label' }, label), note]),
      el('label', { class: 'oc-switch' }, input),
    ]);
    return { node, handle, input, note };
  };

  const rowOf = (section: ProfileSection): SectionRow => {
    const row = rows.get(section.id) ?? buildRow(section);
    rows.set(section.id, row);
    return row;
  };

  const noteOf = ({ id, audience }: ProfileSection, trackerOn: boolean): string => {
    if (id === 'poster') return 'always first';
    if (audience !== 'own') return '';
    return id === 'upsolve' && trackerOn ? 'beside the tracker, only on your profile' : 'only on your profile';
  };

  function refresh(): void {
    if (!sheet.childElementCount) return;
    const view = viewOf();
    const { settings } = panel;
    looks.hidden = !view.skinned;
    card.show(settings.profileCardVariant);
    activity.show(settings.activityLook);

    const trackerOn = isOn('contests');
    const isListedOnPage = ({ id }: ProfileSection): boolean =>
      isOn(id) || id === 'poster' || (id === 'upsolve' && trackerOn);
    const onPage = orderedSections(view, settings).filter(isListedOnPage);
    const off = profileSectionsFor(view).filter((section) => !isListedOnPage(section));
    const movable = movableIds();
    for (const section of [...onPage, ...off]) {
      const { id } = section;
      const { node, handle, input, note } = rowOf(section);
      const on = isOn(id);
      input.checked = on;
      node.toggleAttribute('data-off', !on);
      handle.hidden = !movable.includes(id);
      handle.setAttribute(
        'aria-label',
        `Reorder ${profileSectionLabel(section, panel.viewingSelf)}, ${positionOf(id)}`,
      );
      note.textContent = noteOf(section, trackerOn);
    }
    const nodesOf = (sections: readonly ProfileSection[]): HTMLElement[] =>
      sections.map((section) => rowOf(section).node);
    placeRows(list, [
      onPageLabel,
      ...(view.skinned ? [] : [classicNote]),
      ...nodesOf(onPage),
      ...(onPage.some(({ id }) => isOn(id)) ? [] : [nothingOn]),
      ...(off.length ? [offLabel, ...nodesOf(off)] : []),
    ]);
    undo.hidden = !beforeReset;
    // A group that appears makes the sheet taller, so it moves up instead of leaving the window.
    const lowest = Math.max(SHEET_EDGE_PX, window.innerHeight - sheet.offsetHeight - SHEET_EDGE_PX);
    if (sheet.offsetTop > lowest) sheet.style.top = `${Math.round(lowest)}px`;
  }

  /** Every movable row with the rows without a handle under it, which move with it. */
  const blocks = (): HTMLElement[][] => {
    const found: HTMLElement[][] = [];
    for (const section of orderedSections(viewOf(), panel.settings)) {
      const row = rows.get(section.id);
      if (!row || section.id === 'poster') continue;
      if (!isMovableSection(panel.settings, section.id)) found.at(-1)?.push(row.node);
      else if (isOn(section.id)) found.push([row.node]);
    }
    return found;
  };

  const drag = dragRows({
    list,
    scroller: body,
    handle: '.oc-arrange-handle',
    blocks,
    lifted: (row) => {
      row.querySelector<HTMLElement>('.oc-arrange-handle')?.focus({ preventScroll: true });
      lifted = null;
      markLifted(row.dataset.id ?? '');
      say(`${labelOf(row.dataset.id ?? '')} lifted.`);
    },
    dropped: (row, index, settle) => {
      const id = row.dataset.id ?? '';
      const from = movableIds().indexOf(id);
      markLifted(null);
      if (index === from) slideRows(list, settle);
      else change(moveSection(viewOf(), panel.settings, id, index), settle);
      sayPosition(id);
    },
    cancelled: (settle) => {
      markLifted(null);
      slideRows(list, settle);
      say('Move cancelled.');
    },
  });

  /** Ends a keyboard move and brings back the order from before it. */
  const cancelLift = (): boolean => {
    if (!lifted) return false;
    const { id, before } = lifted;
    setLifted(null);
    if (before.join() !== panel.settings.profileSectionOrder.join()) change({ profileSectionOrder: [...before] });
    rows.get(id)?.node.scrollIntoView({ block: 'nearest' });
    say('Move cancelled.');
    return true;
  };

  const onKey = byUser((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      if (!drag.cancel() && !cancelLift()) return;
    } else {
      const handle = event.target instanceof Element ? event.target.closest('.oc-arrange-handle') : null;
      const id = handle?.closest<HTMLElement>('li')?.dataset.id;
      const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
      if (!id || !by || list.hasAttribute('data-dragging') || !(event.altKey || lifted?.id === id)) return;
      move(id, by);
    }
    // Without this Escape also closes the sheet, and the arrow keys also scroll it.
    event.preventDefault();
    event.stopPropagation();
  });

  const isDefault = ({ profileSectionOrder, profileSections }: SectionChoices): boolean =>
    !profileSectionOrder.length &&
    PROFILE_SECTIONS.every(({ id, onByDefault }) => isProfileSectionOn({ profileSections }, id) === onByDefault);

  const reset = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--sm',
      onclick: byUser(() => {
        const { profileSectionOrder, profileSections } = panel.settings;
        if (!isDefault(panel.settings)) beforeReset = { profileSectionOrder, profileSections };
        change({ profileSectionOrder: [], profileSections: {} });
        say('Order and sections reset.');
      }),
    },
    'Reset order and sections',
  );
  const undo = el(
    'button',
    {
      type: 'button',
      class: `oc-button oc-button--ghost oc-button--sm ${PROFILE_SHEET_CLASS}__action oc-arrange-undo`,
      hidden: true,
      onclick: byUser(() => {
        if (!beforeReset) return;
        const choices = beforeReset;
        beforeReset = null;
        // The button hides with the change, and its focus would go to the page.
        reset.focus();
        change(choices);
        say('Order and sections are back.');
      }),
    },
    'Undo',
  );

  const build = (): void => {
    sheet.addEventListener('keydown', onKey);
    const done = el(
      'button',
      {
        type: 'button',
        class: 'oc-button oc-button--sm',
        popovertarget: CUSTOMIZE_POPOVER_ID,
        popovertargetaction: 'hide',
      },
      'Done',
    );
    const result = el('div', { class: 'oc-arrange-result' }, [status, undo]);
    sheet.append(...sheetParts('Customize profile', done, body, [reset, result, spoken]));
  };

  /** At the button that opened the sheet, on the card or under the sections, else in the middle of the window's height. */
  const place = (): void => {
    const doors = `[popovertarget='${CUSTOMIZE_POPOVER_ID}'][aria-haspopup]`;
    const button = opener?.matches(doors) ? opener : document.querySelector(`.oc-pi-bar ${doors}`);
    const box = button?.getBoundingClientRect();
    if (!box) return;
    const { offsetWidth: width, offsetHeight: height } = sheet;
    const lowest = window.innerHeight - height - SHEET_EDGE_PX;
    const atButton = (!opener || opener === button) && box.bottom > 0 && box.top < window.innerHeight;
    const under = box.bottom + BUTTON_GAP_PX;
    const over = box.top - BUTTON_GAP_PX - height;
    const top = !atButton
      ? (window.innerHeight - height) / 2
      : under > lowest && over >= SHEET_EDGE_PX
        ? over
        : Math.min(under, lowest);
    sheet.style.left = `${sheetLeft(width, box.right)}px`;
    sheet.style.top = `${Math.round(Math.max(SHEET_EDGE_PX, top))}px`;
  };

  const closed = (): void => {
    beforeReset = null;
    const active = document.activeElement;
    // A press outside the sheet may have put the focus on another control.
    if (active && active !== document.body && !sheet.contains(active) && active.checkVisibility()) return;
    opener?.focus({ preventScroll: true });
  };
  /** A picker that a row opened closes the sheet. It brings the sheet back, or a press outside closes both. */
  const onPickerToggle = (event: ToggleEvent): void => {
    const popover = event.target;
    if (event.newState !== 'closed' || popover === sheet || !(popover instanceof HTMLElement)) return;
    if (!popover.classList.contains(PROFILE_SHEET_CLASS)) return;
    if (document.querySelector(`#${CUSTOMIZE_POPOVER_ID}:popover-open`)) return;
    endVisit();
    closed();
  };
  const endVisit = (): void => {
    visiting = false;
    document.removeEventListener('toggle', onPickerToggle, true);
  };
  function visitPicker(
    name: typeof OPEN_CARD_STYLE_EVENT | typeof OPEN_ACTIVITY_STYLE_EVENT,
    anchor: HTMLElement,
  ): void {
    visiting = true;
    document.addEventListener('toggle', onPickerToggle, true);
    emitPageEvent(name, { anchor });
  }

  sheet.addEventListener('beforetoggle', (event) => {
    if (event.newState !== 'open') {
      drag.cancel();
      setLifted(null);
      scrollKept = body.scrollTop;
      return;
    }
    count('profile.customize');
    // Back from a picker the focus is still in it, and the sheet keeps the opener it had. Else an old one never counts.
    opener = openerNow(sheet) ?? (visiting ? opener : null);
    if (!sheet.childElementCount) build();
    say(beforeReset ? 'Order and sections reset.' : '');
    refresh();
    sheet.autofocus = true;
    // The sheet has a size only once it shows, and this runs before that frame is drawn.
    const isBack = visiting;
    endVisit();
    requestAnimationFrame(() => {
      if (!isBack) place();
      body.scrollTop = scrollKept;
    });
  });
  sheet.addEventListener('toggle', (event) => {
    if (event.newState === 'closed' && !visiting) closed();
  });
  return { element: sheet, refresh };
}
