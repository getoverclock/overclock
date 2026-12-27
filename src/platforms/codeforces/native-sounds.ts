import type { SoundMoment } from '@/core/sound/moments';
import { playSound } from '@/core/sound/sound-player';

/**
 * When a row plays: `press` on `pointerdown` (or the `click` of Enter on a focused link), `submit` when its form is
 * sent, `open` when its popover opens.
 */
export type NativeSoundTrigger = 'press' | 'submit' | 'open';

/** A native control and the moment it plays. */
export interface NativeSound {
  readonly name: string;
  readonly selector: string;
  readonly moment: SoundMoment;
  readonly on: NativeSoundTrigger;
}

/**
 * Native Codeforces controls, and the Overclock controls that stand in for them in the bar, the section tabs and the
 * problemset toolbar, mapped to moments the way the skin catalog maps native elements to parts. For one trigger, the
 * first row that matches wins.
 */
export const NATIVE_SOUNDS: readonly NativeSound[] = [
  { name: 'top bar', selector: 'ul.main-menu-list > li > a, a.oc-nav__item', moment: 'tab-switched', on: 'press' },
  {
    name: 'section tabs',
    selector: 'ul.second-level-menu-list > li > a, a.oc-tab, a.oc-barmenu__item',
    moment: 'tab-switched',
    on: 'press',
  },
  { name: 'pagination', selector: '.pagination a', moment: 'page-turned', on: 'press' },
  { name: 'problem tags', selector: 'table.problems a.notice[href*="tags="]', moment: 'filter-changed', on: 'press' },
  { name: 'rating ranges', selector: '.oc-psbar-menu a.oc-menu__item', moment: 'filter-changed', on: 'press' },
  {
    name: 'problemset filter',
    selector: 'form:has([class*="_FilterByTagsFrame_"])',
    moment: 'filter-changed',
    on: 'submit',
  },
  { name: 'menus', selector: '[popover][role="menu"]', moment: 'menu-opened', on: 'open' },
];

/** Editors and text fields: keys typed there never play a sound. */
const TYPING_TARGETS =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), .ace_editor, .cm-editor';

/** The moment `trigger` plays at `target`, or `null` when no row has it or the target is a text field. */
export function nativeMomentAt(target: EventTarget | null, trigger: NativeSoundTrigger = 'press'): SoundMoment | null {
  if (!(target instanceof Element)) return null;
  if (trigger === 'press' && target.closest(TYPING_TARGETS)) return null;
  for (const row of NATIVE_SOUNDS)
    if (row.on === trigger && (trigger === 'press' ? target.closest(row.selector) : target.matches(row.selector)))
      return row.moment;
  return null;
}

/**
 * One delegated listener per trigger for every row of `NATIVE_SOUNDS`. A press plays on `pointerdown`, so the sound
 * ends before the next page replaces this one. Popovers fire `toggle` without bubbling, so it is caught on the way
 * down.
 */
export function startNativeSounds(root: Document = document): void {
  const play = (target: EventTarget | null, trigger: NativeSoundTrigger): void => {
    const moment = nativeMomentAt(target, trigger);
    if (moment) playSound(moment);
  };
  const options = { capture: true, passive: true };
  root.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button === 0) play(event.target, 'press');
    },
    options,
  );
  root.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0) play(event.target, 'press');
    },
    options,
  );
  root.addEventListener(
    'submit',
    (event) => {
      play(event.target, 'submit');
    },
    options,
  );
  root.addEventListener(
    'toggle',
    (event) => {
      if (event.newState === 'open') play(event.target, 'open');
    },
    options,
  );
}
