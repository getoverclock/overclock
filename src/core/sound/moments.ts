import type { SoundRole } from './roles';

/** Sound groups the user switches on and off one by one. */
export type SoundGroup = 'verdicts' | 'contest' | 'actions' | 'navigation' | 'hover' | 'voice' | 'ambience';

export interface MomentInfo {
  readonly role: SoundRole;
  readonly group: SoundGroup;
}

const m = (role: SoundRole, group: SoundGroup): MomentInfo => ({ role, group });

/**
 * Every moment that can play a sound. Features name the moment and never a sound; the profile decides what the
 * moment's role sounds like. The names are a contract with the features that fire them.
 */
export const MOMENTS = {
  'submit-sent': m('send', 'verdicts'),
  'judging-progress': m('progress', 'verdicts'),
  'verdict-accepted': m('success-big', 'verdicts'),
  'verdict-rejected': m('failure-big', 'verdicts'),
  'verdict-compile-error': m('error', 'verdicts'),
  'samples-passed': m('success-small', 'verdicts'),
  'samples-failed': m('failure-small', 'verdicts'),

  'contest-starting': m('alert', 'contest'),
  'contest-started': m('start', 'contest'),
  'contest-ending-soon': m('alert', 'contest'),
  'contest-ended': m('end', 'contest'),

  'toggle-on': m('toggle-on', 'actions'),
  'toggle-off': m('toggle-off', 'actions'),
  copied: m('confirm', 'actions'),
  'note-opened': m('open', 'actions'),
  'note-saved': m('confirm', 'actions'),
  'note-hidden': m('close', 'actions'),
  'note-shown': m('open', 'actions'),
  'timer-started': m('toggle-on', 'actions'),
  'timer-paused': m('toggle-off', 'actions'),
  'timer-nudge': m('alert', 'actions'),
  'friend-added': m('confirm', 'actions'),
  'friend-removed': m('toggle-off', 'actions'),
  'theme-changed': m('confirm', 'actions'),
  'zen-entered': m('open', 'actions'),
  'zen-exited': m('close', 'actions'),
  'data-exported': m('confirm', 'actions'),
  'data-imported': m('confirm', 'actions'),
  'action-failed': m('error', 'actions'),

  'palette-opened': m('open', 'navigation'),
  'palette-closed': m('close', 'navigation'),
  'selection-moved': m('tick', 'navigation'),
  'item-chosen': m('tap', 'navigation'),
  'tab-switched': m('page-turn', 'navigation'),
  'page-turned': m('page-turn', 'navigation'),
  'menu-opened': m('open', 'navigation'),
  'filter-changed': m('toggle-on', 'navigation'),
  'peek-opened': m('open', 'navigation'),

  hover: m('tick', 'hover'),

  'message-spoken': m('speak', 'voice'),
} as const satisfies Record<string, MomentInfo>;

export type SoundMoment = keyof typeof MOMENTS;

export const SOUND_MOMENTS = Object.keys(MOMENTS) as readonly SoundMoment[];
